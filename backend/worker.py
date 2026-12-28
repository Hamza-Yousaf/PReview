import logging
import os
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory

from celery import Celery
from celery.signals import worker_init
from sqlalchemy import update
from sqlalchemy.orm import Session

from auth import get_access_token
from combine import combine_findings
from complexity import compare_complexity, get_scores
from database import SessionLocal, engine
from fetch import download_code, get_changed_files
from limits import time_limit
from lizard_analyzer import run_lizard
from matching import get_fingerprint, mark_introduced
from models import Analysis, Finding, User
from osv_analyzer import run_osv_scanner
from semgrep_analyzer import run_semgrep
from settings import ANALYZER_TIMEOUT

REDIS_URL = os.environ["REDIS_URL"]

celery_app = Celery("worker", broker=REDIS_URL)

logger = logging.getLogger(__name__)

# Each one takes the folder with the code and returns a list of findings
ANALYZERS = {
    "Semgrep": run_semgrep,
    "Lizard": run_lizard,
    "OSV-Scanner": run_osv_scanner,
}


def run_analyzer(
    analyzer: Callable[[Path], list[Finding]],
    code: Path | None,
    renames: dict[str, str],
) -> list[Finding]:
    """Run an analyzer on one version of the code and add fingerprints.

    The renames give the new name of each file that is renamed later.
    """
    if not code:
        return []
    findings = analyzer(code)
    for finding in findings:
        # Using the new name in both versions lets renamed files match
        file = renames.get(finding.file, finding.file)
        finding.fingerprint = get_fingerprint(finding, code, file)
    return findings


def analyze(db: Session, analysis: Analysis):
    """Add the findings to an analysis, along with the analyzers that failed."""
    user = db.get_one(User, analysis.user_id)
    access_token = get_access_token(user, db)
    repo = analysis.repo
    changed_files = get_changed_files(access_token, repo, analysis.pull_number)
    old_files = [old for old, new in changed_files if old]
    new_files = [new for old, new in changed_files if new]
    renames = {old: new for old, new in changed_files if old and new}
    findings: list[Finding] = []
    failed: list[str] = []

    # The folder is deleted at the end, even after an error.
    # The code in it is untrusted, so it must only be read and never run.
    with TemporaryDirectory() as folder:
        # A version is None without files, such as before a PR that only adds some
        old_code = new_code = None
        if old_files:
            old_code = download_code(
                access_token,
                repo,
                analysis.merge_base,
                old_files,
                Path(folder, "before"),
            )
        if new_files:
            new_code = download_code(
                access_token,
                repo,
                analysis.head_commit,
                new_files,
                Path(folder, "after"),
            )

        for name, analyzer in ANALYZERS.items():
            # A failure in either version drops both, because they can't be compared
            try:
                with time_limit(ANALYZER_TIMEOUT):
                    before = run_analyzer(analyzer, old_code, renames)
                    after = run_analyzer(analyzer, new_code, {})
                    mark_introduced(before, after)
                    if name == "Lizard":
                        # Decides again, by score instead of by code
                        old_scores = get_scores(old_code, renames)
                        compare_complexity(old_scores, get_scores(new_code, {}), after)
            except Exception:
                logger.exception("%s failed in analysis %s", name, analysis.id)
                failed.append(name)
            else:
                findings += after

    # Combined only now, because matching compares each rule separately
    for finding in combine_findings(findings):
        finding.analysis_id = analysis.id
        db.add(finding)
    analysis.failed_analyzers = failed


def get_final_status(failed: list[str]) -> str:
    if not failed:
        return "completed"
    return "failed" if len(failed) == len(ANALYZERS) else "partial"


# Celery calls this when the worker starts, before it takes any jobs
@worker_init.connect
def fail_interrupted_analyses(**kwargs):
    """Mark analyses that were running when the worker stopped as failed.

    They would stay on running and block new analyses of the pull request.
    """
    with SessionLocal() as db:
        db.execute(
            update(Analysis).where(Analysis.status == "running").values(status="failed")
        )
        db.commit()
    # The processes that run the jobs are copies of this one,
    # and they can't share its database connection
    engine.dispose()


@celery_app.task
def run_analysis(analysis_id: int):
    with SessionLocal() as db:
        analysis = db.get_one(Analysis, analysis_id)
        analysis.status = "running"
        db.commit()

        try:
            analyze(db, analysis)
            # Saves the findings and the status together
            analysis.status = get_final_status(analysis.failed_analyzers)
            db.commit()
        except Exception:
            # Drops any findings that were not saved yet
            db.rollback()
            analysis.status = "failed"
            db.commit()
            # Lets Celery log the error
            raise
