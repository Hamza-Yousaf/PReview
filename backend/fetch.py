from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import github


def get_commits(access_token: str, repo: str, pull_number: int) -> tuple[str, str]:
    """Return the pull request's head commit and merge base."""
    url = f"https://api.github.com/repos/{repo}"
    pull = github.get(access_token, f"{url}/pulls/{pull_number}").json()
    base = pull["base"]["sha"]
    head = pull["head"]["sha"]
    comparison = github.get(access_token, f"{url}/compare/{base}...{head}").json()
    return head, comparison["merge_base_commit"]["sha"]


def download_code(access_token: str, repo: str, commit: str, folder: Path) -> Path:
    """Download the code at a commit and return the folder that holds it."""
    # Commits from forks are available through the original repo too
    response = github.get(
        access_token,
        f"https://api.github.com/repos/{repo}/zipball/{commit}",
        # GitHub redirects to a download link, which can be slow for large repos
        follow_redirects=True,
        timeout=60,
    )
    # This only writes files, and never outside the folder
    with ZipFile(BytesIO(response.content)) as archive:
        archive.extractall(folder)
    # GitHub puts all the code inside a single folder
    return next(folder.iterdir())
