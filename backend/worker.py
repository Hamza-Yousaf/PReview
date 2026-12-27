import os
import time

from celery import Celery

from database import SessionLocal
from models import Analysis

REDIS_URL = os.environ["REDIS_URL"]

celery_app = Celery("worker", broker=REDIS_URL)


def analyze():
    # Stands in for the real analysis, which comes later
    time.sleep(5)


@celery_app.task
def run_analysis(analysis_id: int):
    with SessionLocal() as db:
        analysis = db.get_one(Analysis, analysis_id)
        analysis.status = "running"
        db.commit()

        try:
            analyze()
        except Exception:
            analysis.status = "failed"
            db.commit()
            # Lets Celery log the error
            raise

        analysis.status = "completed"
        db.commit()
