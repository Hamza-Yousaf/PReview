import os
from pathlib import Path
from tempfile import TemporaryDirectory

from celery import Celery
from sqlalchemy.orm import Session

from auth import get_access_token
from combine import combine_findings
from complexity import Scores, compare_complexity, get_scores
from database import SessionLocal
from fetch import download_code, get_changed_files
from lizard_analyzer import run_lizard
from matching import get_fingerprint, mark_introduced
from models import Analysis, Finding, User
from semgrep_analyzer import run_semgrep

REDIS_URL = os.environ["REDIS_URL"]

celery_app = Celery("worker", broker=REDIS_URL)

# Each one takes the folder with the code and returns a list of findings
ANALYZERS = [run_semgrep, run_lizard]


def analyze_version(
    access_token: str,
    repo: str,
    commit: str,
    files: list[str],
    renames: dict[str, str],
    folder: Path,
) -> tuple[list[Finding], Scores]:
    """Analyze the given files as they were at a commit.

    Returns the findings and the complexity of every function.

    The renames give the new name of each file that is renamed later.
    """
    # For example, a pull request that only adds files has none before it
    if not files:
        return [], {}
    code = download_code(access_token, repo, commit, files, folder)
    findings = [finding for analyzer in ANALYZERS for finding in analyzer(code)]
    for finding in findings:
        # Using the new name in both versions lets renamed files match
        file = renames.get(finding.file, finding.file)
        finding.fingerprint = get_fingerprint(finding, code, file)
    return findings, get_scores(code, renames)


def analyze(db: Session, analysis: Analysis):
    user = db.get_one(User, analysis.user_id)
    access_token = get_access_token(user, db)
    repo = analysis.repo
    changed_files = get_changed_files(access_token, repo, analysis.pull_number)
    old_files = [old for old, new in changed_files if old]
    new_files = [new for old, new in changed_files if new]
    renames = {old: new for old, new in changed_files if old and new}

    # The folder is deleted at the end, even after an error.
    # The code in it is untrusted, so it must only be read and never run.
    with TemporaryDirectory() as folder:
        before, old_scores = analyze_version(
            access_token,
            repo,
            analysis.merge_base,
            old_files,
            renames,
            Path(folder, "before"),
        )
        after, new_scores = analyze_version(
            access_token,
            repo,
            analysis.head_commit,
            new_files,
            {},
            Path(folder, "after"),
        )

    mark_introduced(before, after)
    # Decides again for complex functions, by score instead of by code
    compare_complexity(old_scores, new_scores, after)
    # Combined only now, because matching compares each rule separately
    for finding in combine_findings(after):
        finding.analysis_id = analysis.id
        db.add(finding)


@celery_app.task
def run_analysis(analysis_id: int):
    with SessionLocal() as db:
        analysis = db.get_one(Analysis, analysis_id)
        analysis.status = "running"
        db.commit()

        try:
            analyze(db, analysis)
            # Saves the findings and the status together
            analysis.status = "completed"
            db.commit()
        except Exception:
            # Drops any findings that were not saved yet
            db.rollback()
            analysis.status = "failed"
            db.commit()
            # Lets Celery log the error
            raise
