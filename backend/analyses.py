from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from kombu.exceptions import OperationalError
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import CurrentUser, get_access_token
from database import get_db
from fetch import get_commits
from models import SEVERITIES, Analysis
from worker import run_analysis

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
    # Only dependency findings have these four
    package: str | None
    version: str | None
    fixed_version: str | None
    advisory_url: str | None


class FindingsResponse(BaseModel):
    findings: list[FindingResponse]


def to_dict(analysis: Analysis) -> dict:
    return {
        "id": analysis.id,
        "status": analysis.status,
        "head_commit": analysis.head_commit,
        "failed_analyzers": analysis.failed_analyzers,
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

    try:
        run_analysis.delay(analysis.id)
    except OperationalError:
        # Without this it would stay queued and block new analyses
        analysis.status = "failed"
        db.commit()
        raise HTTPException(503, "Could not queue the analysis. Is Redis running?")
    return to_dict(analysis)


@router.get("/repos/{owner}/{name}/pulls/{number}/analyses/latest")
def get_latest_analysis(
    owner: str,
    name: str,
    number: int,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
):
    """Return the user's newest analysis of a pull request, or null."""
    analysis = db.scalar(
        select(Analysis)
        .where(
            Analysis.user_id == user.id,
            Analysis.repo == f"{owner}/{name}",
            Analysis.pull_number == number,
        )
        .order_by(Analysis.id.desc())
        .limit(1)
    )
    return to_dict(analysis) if analysis else None


# FastAPI only returns the fields listed in the response model
@router.get("/analyses/{analysis_id}/findings", response_model=FindingsResponse)
def list_findings(
    analysis_id: int,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
):
    analysis = db.get(Analysis, analysis_id)
    if not analysis or analysis.user_id != user.id:
        raise HTTPException(404, "Analysis not found.")
    findings = sorted(
        analysis.findings,
        key=lambda finding: (
            SEVERITIES.index(finding.severity),
            finding.file,
            finding.start_line,
        ),
    )
    return {"findings": findings}
