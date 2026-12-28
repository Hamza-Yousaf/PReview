from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from fastapi import HTTPException

import github
from settings import MAX_CHANGED_FILES


def get_commits(access_token: str, repo: str, pull_number: int) -> tuple[str, str]:
    """Return the pull request's head commit and merge base.

    Pull requests that change too many files are refused.
    """
    url = f"https://api.github.com/repos/{repo}"
    pull = github.get(access_token, f"{url}/pulls/{pull_number}").json()
    if pull["changed_files"] > MAX_CHANGED_FILES:
        raise HTTPException(
            422,
            f"This pull request changes {pull['changed_files']} files. "
            f"PReview can analyze at most {MAX_CHANGED_FILES}.",
        )
    base = pull["base"]["sha"]
    head = pull["head"]["sha"]
    comparison = github.get(access_token, f"{url}/compare/{base}...{head}").json()
    return head, comparison["merge_base_commit"]["sha"]


def get_changed_files(
    access_token: str, repo: str, pull_number: int
) -> list[tuple[str | None, str | None]]:
    """Return the path of each changed file before and after the pull request.

    Added files have no path before, and deleted files have none after.
    """
    # GitHub returns at most 3000 files here
    files = github.get_all(access_token, f"/repos/{repo}/pulls/{pull_number}/files")
    paths: list[tuple[str | None, str | None]] = []
    for file in files:
        name = file["filename"]
        if file["status"] == "added":
            paths.append((None, name))
        elif file["status"] == "removed":
            paths.append((name, None))
        elif file["status"] == "renamed":
            paths.append((file["previous_filename"], name))
        else:
            paths.append((name, name))
    return paths


def download_code(
    access_token: str, repo: str, commit: str, files: list[str], folder: Path
) -> Path:
    """Download the given files at a commit and return the folder that holds them."""
    # Commits from forks are available through the original repo too
    response = github.get(
        access_token,
        f"https://api.github.com/repos/{repo}/zipball/{commit}",
        # GitHub redirects to a download link, which can be slow for large repos
        follow_redirects=True,
        timeout=60,
    )
    with ZipFile(BytesIO(response.content)) as archive:
        names = archive.namelist()
        # GitHub puts all the code inside a single folder
        root = names[0].split("/")[0]
        code = folder / root
        code.mkdir(parents=True)
        for name in names:
            if name.removeprefix(f"{root}/") in files:
                # This only writes files, and never outside the folder
                archive.extract(name, folder)
    return code
