import os
from pathlib import Path
from tempfile import TemporaryDirectory

from celery import Celery
from sqlalchemy.orm import Session

from auth import get_access_token
from database import SessionLocal
from fetch import download_code, get_commits
from models import Analysis, User

REDIS_URL = os.environ["REDIS_URL"]

celery_app = Celery("worker", broker=REDIS_URL)


def analyze(db: Session, analysis: Analysis):
    user = db.get_one(User, analysis.user_id)
    access_token = get_access_token(user, db)

    head, merge_base = get_commits(access_token, analysis.repo, analysis.pull_number)
    analysis.head_commit = head
    analysis.merge_base = merge_base
    db.commit()

    # The folder is deleted at the end, even after an error.
    # The code in it is untrusted, so it must only be read and never run.
    with TemporaryDirectory() as folder:
        download_code(access_token, analysis.repo, head, Path(folder, "head"))
        download_code(access_token, analysis.repo, merge_base, Path(folder, "base"))
        # The analyzers will run here


@celery_app.task
def run_analysis(analysis_id: int):
    with SessionLocal() as db:
        analysis = db.get_one(Analysis, analysis_id)
        analysis.status = "running"
        db.commit()

        try:
            analyze(db, analysis)
        except Exception:
            analysis.status = "failed"
            db.commit()
            # Lets Celery log the error
            raise

        analysis.status = "completed"
        db.commit()
