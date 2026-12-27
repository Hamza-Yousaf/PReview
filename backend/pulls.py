from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

import github
from auth import get_access_token

router = APIRouter()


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
                # GitHub shows deleted accounts as "ghost"
                "author": pull["user"]["login"] if pull["user"] else "ghost",
                "branch": pull["head"]["ref"],
                # GitHub counts merged pull requests as closed
                "status": "merged" if pull["merged_at"] else pull["state"],
                "updated_at": pull["updated_at"],
            }
            for pull in response.json()
        ],
        "has_next": "next" in response.links,
    }
