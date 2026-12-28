from typing import Annotated

from fastapi import APIRouter, Depends

import github
from routes.auth import get_access_token
from settings import GITHUB_APP_SLUG

router = APIRouter()


@router.get("/repos")
def list_repos(access_token: Annotated[str, Depends(get_access_token)]):
    repos = []
    # The app is installed separately on each user or organization account
    for installation in github.get_all(
        access_token, "/user/installations", "installations"
    ):
        # GitHub refuses requests for suspended installations
        if installation["suspended_at"]:
            continue
        repos += github.get_all(
            access_token,
            f"/user/installations/{installation['id']}/repositories",
            "repositories",
        )

    return {
        "repos": [
            {"full_name": repo["full_name"], "private": repo["private"]}
            for repo in sorted(repos, key=lambda repo: repo["full_name"].lower())
        ],
        "install_url": f"https://github.com/apps/{GITHUB_APP_SLUG}/installations/new",
    }
