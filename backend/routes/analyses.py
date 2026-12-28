import logging
from collections.abc import Iterable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from kombu.exceptions import OperationalError
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from analysis.matching import compare_findings
from database import get_db
from fetch import get_commits
from logs import current_analysis
from models import CATEGORIES, SEVERITIES, Analysis, Finding, User
from routes.auth import CurrentUser, get_access_token
from worker import run_analysis

logger = logging.getLogger(__name__)

router = APIRouter()


class FindingResponse(BaseModel):
    id: int
    severity: str
    category: str
    message: str
    other_messages: list[str]
    file: str
    start_line: int
    end_line: int
    # Empty for findings saved before matching was added
    introduced: bool | None
    snippet: str
    # Empty without a snippet, and for findings saved before this was added
    snippet_start: int | None
    # Only dependency findings have these five
    package: str | None
    version: str | None
    fixed_version: str | None
    advisory_url: str | None
    advisory_details: str | None


class FindingsResponse(BaseModel):
    findings: list[FindingResponse]
    # Every file with findings, whatever the filters are
    files: list[str]


class ComparisonResponse(BaseModel):
    previous_id: int
    previous_commit: str
    # Whether an analyzer failed in either analysis, so the groups may be wrong
    partial: bool
    resolved: list[FindingResponse]
    remaining: list[FindingResponse]
    added: list[FindingResponse]


def get_analysis(db: Session, analysis_id: int, user: User) -> Analysis:
    analysis = db.get(Analysis, analysis_id)
    if not analysis or analysis.user_id != user.id:
        raise HTTPException(404, "Analysis not found.")
    return analysis


def sort_findings(findings: Iterable[Finding]) -> list[Finding]:
    """Sort findings by severity, most serious first, and then by place."""
    return sorted(
        findings,
        key=lambda finding: (
            SEVERITIES.index(finding.severity),
            finding.file,
            finding.start_line,
        ),
    )


# The introduced count is None if the findings were never matched
def to_dict(analysis: Analysis, findings: int, introduced: int | None) -> dict:
    return {
        "id": analysis.id,
        "created_at": analysis.created_at,
        "status": analysis.status,
        "head_commit": analysis.head_commit,
        "failed_analyzers": analysis.failed_analyzers,
        "error": analysis.error,
        "findings": findings,
        "introduced": introduced,
    }


# 202 means the work was accepted but isn't finished
@router.post("/repos/{owner}/{name}/pulls/{number}/analyses", status_code=202)
def start_analysis(
    owner: str,
    name: str,
    number: int,
    user: CurrentUser,
    access_token: Annotated[str, Depends(get_access_token)],
    db: Annotated[Session, Depends(get_db)],
):
    repo = f"{owner}/{name}"
    head, merge_base = get_commits(access_token, repo, number)
    analysis = Analysis(
        user_id=user.id,
        repo=repo,
        pull_number=number,
        head_commit=head,
        merge_base=merge_base,
    )
    db.add(analysis)
    try:
        db.commit()
    except IntegrityError:
        # The database allows only one active analysis per pull request
        raise HTTPException(409, "This pull request is already being analyzed.")

    current_analysis.set(analysis.id)
    try:
        run_analysis.delay(analysis.id)
    except OperationalError:
        # Without this it would stay queued and block new analyses
        analysis.status = "failed"
        analysis.error = (
            "Could not queue the analysis. Check that Redis is running, then try again."
        )
        db.commit()
        raise HTTPException(503, analysis.error)
    logger.info("Queued the analysis of %s#%s", repo, number)
    return to_dict(analysis, findings=0, introduced=0)


@router.get("/repos/{owner}/{name}/pulls/{number}/analyses")
def list_analyses(
    owner: str,
    name: str,
    number: int,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
):
    """Return the user's analyses of a pull request, newest first."""
    # Counting in the same query avoids another one for each analysis.
    # The outer join keeps analyses without findings
    rows = db.execute(
        select(
            Analysis,
            func.count(Finding.id),
            # Leaves out findings that were never matched
            func.count(Finding.introduced),
            func.count().filter(Finding.introduced.is_(True)),
        )
        .select_from(Analysis)
        .outerjoin(Finding, Finding.analysis_id == Analysis.id)
        .where(
            Analysis.user_id == user.id,
            Analysis.repo == f"{owner}/{name}",
            Analysis.pull_number == number,
        )
        .group_by(Analysis.id)
        .order_by(Analysis.id.desc())
    )
    return [
        to_dict(analysis, findings, introduced if matched == findings else None)
        for analysis, findings, matched, introduced in rows
    ]


# FastAPI only returns the fields listed in the response model
@router.get("/analyses/{analysis_id}/findings", response_model=FindingsResponse)
def list_findings(
    analysis_id: int,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
    # Optional query parameters, such as ?severity=High&introduced=true
    severity: str | None = None,
    category: str | None = None,
    file: str | None = None,
    introduced: bool | None = None,
):
    analysis = get_analysis(db, analysis_id, user)
    query = select(Finding).where(Finding.analysis_id == analysis.id)
    if severity is not None:
        query = query.where(Finding.severity == severity)
    if category is not None:
        query = query.where(Finding.category == category)
    if file is not None:
        query = query.where(Finding.file == file)
    if introduced is not None:
        query = query.where(Finding.introduced == introduced)
    findings = sort_findings(db.scalars(query))
    files = db.scalars(
        select(Finding.file)
        .where(Finding.analysis_id == analysis.id)
        .distinct()
        .order_by(Finding.file)
    ).all()
    return {"findings": findings, "files": files}


@router.get("/analyses/{analysis_id}/summary")
def get_summary(
    analysis_id: int,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
):
    """Count the introduced findings, or return null if they were never matched."""
    analysis = get_analysis(db, analysis_id, user)
    # Each row is a severity, a category, whether it was introduced, and a count
    rows = db.execute(
        select(Finding.severity, Finding.category, Finding.introduced, func.count())
        .where(Finding.analysis_id == analysis.id)
        .group_by(Finding.severity, Finding.category, Finding.introduced)
    ).all()
    if any(introduced is None for _, _, introduced, _ in rows):
        return None

    severities = dict.fromkeys(SEVERITIES, 0)
    categories = dict.fromkeys(CATEGORIES, 0)
    for severity, category, introduced, count in rows:
        if introduced:
            severities[severity] += count
            categories[category] += count
    # Leave out the zeros
    return {
        "severities": {name: count for name, count in severities.items() if count},
        "categories": {name: count for name, count in categories.items() if count},
    }


@router.get(
    "/analyses/{analysis_id}/comparison", response_model=ComparisonResponse | None
)
def get_comparison(
    analysis_id: int,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
):
    """Compare an analysis with the previous one of the same pull request.

    Returns null if there is no previous one, or if either was never matched.
    """
    analysis = get_analysis(db, analysis_id, user)
    # The others have no findings to compare
    finished = ["completed", "partial"]
    if analysis.status not in finished:
        return None
    previous = db.scalar(
        select(Analysis)
        .where(
            Analysis.user_id == user.id,
            Analysis.repo == analysis.repo,
            Analysis.pull_number == analysis.pull_number,
            Analysis.id < analysis.id,
            Analysis.status.in_(finished),
        )
        .order_by(Analysis.id.desc())
        .limit(1)
    )
    if not previous:
        return None

    before = get_findings(db, previous)
    after = get_findings(db, analysis)
    if any(finding.fingerprint is None for finding in before + after):
        return None
    resolved, remaining, added = compare_findings(before, after)
    return {
        "previous_id": previous.id,
        "previous_commit": previous.head_commit,
        "partial": "partial" in [previous.status, analysis.status],
        "resolved": sort_findings(resolved),
        "remaining": sort_findings(remaining),
        "added": sort_findings(added),
    }


def get_findings(db: Session, analysis: Analysis) -> list[Finding]:
    # The order decides which copy of a repeated problem counts as added
    query = select(Finding).where(Finding.analysis_id == analysis.id)
    return list(db.scalars(query.order_by(Finding.id)))


@router.get("/repos/{owner}/{name}/trend")
def get_trend(
    owner: str,
    name: str,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
):
    """Count the introduced findings of each analyzed pull request, oldest first."""
    # The highest ID of each pull request is its latest analysis.
    # Partial analyses are left out because their counts may be too low
    latest = (
        select(func.max(Analysis.id))
        .where(
            Analysis.user_id == user.id,
            Analysis.repo == f"{owner}/{name}",
            Analysis.status == "completed",
        )
        .group_by(Analysis.pull_number)
    )
    rows = db.execute(
        select(
            Analysis,
            # One count for each severity
            *[
                func.count().filter(
                    Finding.introduced.is_(True), Finding.severity == severity
                )
                for severity in SEVERITIES
            ],
        )
        .select_from(Analysis)
        # The outer join keeps analyses without findings
        .outerjoin(Finding, Finding.analysis_id == Analysis.id)
        .where(Analysis.id.in_(latest))
        .group_by(Analysis.id)
        # Leaves out analyses whose findings were never matched
        .having(func.count(Finding.id) == func.count(Finding.introduced))
        # IDs go up over time, and older analyses have no date
        .order_by(Analysis.id)
    )
    return [
        {
            "pull_number": analysis.pull_number,
            "analysis_id": analysis.id,
            "created_at": analysis.created_at,
            "severities": dict(zip(SEVERITIES, counts)),
        }
        for analysis, *counts in rows
    ]
