from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

import github
from diff import parse_patch
from routes.auth import get_access_token

router = APIRouter()


def get_author(pull: dict) -> str:
    # GitHub shows deleted accounts as "ghost"
    return pull["user"]["login"] if pull["user"] else "ghost"


def get_status(pull: dict) -> str:
    # GitHub counts merged pull requests as closed
    return "merged" if pull["merged_at"] else pull["state"]


@router.get("/repos/{owner}/{name}/pulls")
def list_pulls(
    owner: str,
    name: str,
    access_token: Annotated[str, Depends(get_access_token)],
    state: Literal["open", "closed"] = "open",
    page: Annotated[int, Query(ge=1)] = 1,
):
    response = github.get(
        access_token,
        f"https://api.github.com/repos/{owner}/{name}/pulls"
        f"?state={state}&page={page}&sort=updated&direction=desc",
    )
    return {
        "pulls": [
            {
                "number": pull["number"],
                "title": pull["title"],
                "author": get_author(pull),
                "branch": pull["head"]["ref"],
                "status": get_status(pull),
                "updated_at": pull["updated_at"],
            }
            for pull in response.json()
        ],
        "has_next": "next" in response.links,
    }


@router.get("/repos/{owner}/{name}/pulls/{number}")
def get_pull(
    owner: str,
    name: str,
    number: int,
    access_token: Annotated[str, Depends(get_access_token)],
):
    path = f"/repos/{owner}/{name}/pulls/{number}"
    pull = github.get(access_token, f"https://api.github.com{path}").json()
    # GitHub returns at most 250 commits here
    commits = github.get_all(access_token, f"{path}/commits")
    return {
        "number": pull["number"],
        "title": pull["title"],
        "description": pull["body"],
        "author": get_author(pull),
        "branch": pull["head"]["ref"],
        "base_branch": pull["base"]["ref"],
        "status": get_status(pull),
        "url": pull["html_url"],
        "head_commit": pull["head"]["sha"],
        "commits": [
            {
                "sha": commit["sha"],
                # The first line is the commit's title
                "message": commit["commit"]["message"].split("\n")[0],
                "author": commit["commit"]["author"]["name"],
                "url": commit["html_url"],
            }
            for commit in commits
        ],
    }


@router.get("/repos/{owner}/{name}/pulls/{number}/files")
def list_files(
    owner: str,
    name: str,
    number: int,
    access_token: Annotated[str, Depends(get_access_token)],
):
    # GitHub returns at most 3000 files here
    files = github.get_all(access_token, f"/repos/{owner}/{name}/pulls/{number}/files")
    return {
        "files": [
            {
                "name": file["filename"],
                "old_name": file.get("previous_filename"),
                "status": "deleted" if file["status"] == "removed" else file["status"],
                "additions": file["additions"],
                "deletions": file["deletions"],
                # GitHub gives no patch for binary files and very large changes
                "lines": parse_patch(file["patch"]) if "patch" in file else None,
            }
            for file in files
        ]
    }
