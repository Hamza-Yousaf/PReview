import logging
from typing import Any

import httpx
from fastapi import HTTPException

logger = logging.getLogger(__name__)


def get(access_token: str, url: str, **options: Any) -> httpx.Response:
    """Send a request to the GitHub API, turning failures into clear errors.

    The options are passed on to httpx.
    """
    try:
        response = httpx.get(
            url, headers={"Authorization": f"Bearer {access_token}"}, **options
        )
    except httpx.HTTPError:
        raise HTTPException(502, "Could not reach GitHub. Please try again.")

    if response.status_code == 401:
        raise HTTPException(401, "GitHub access has ended. Please log in again.")
    # GitHub also says 404 for private repos the app can't read
    if response.status_code == 404:
        raise HTTPException(404, "Not found, or PReview has no access to it.")
    # GitHub uses 403 for missing permissions too, so check the message
    if response.status_code == 429 or (
        response.status_code == 403 and "rate limit" in response.text.lower()
    ):
        raise HTTPException(429, "GitHub's rate limit was reached. Try again later.")
    if not response.is_success:
        logger.warning(
            "GitHub returned %s for %s: %s",
            response.status_code,
            url,
            # Long enough for GitHub's explanation
            response.text[:300],
        )
    if response.status_code == 403:
        raise HTTPException(
            403, "GitHub refused access. Check the permissions of your GitHub App."
        )
    if not response.is_success:
        raise HTTPException(
            502,
            f"GitHub returned an error ({response.status_code}). Please try again.",
        )
    return response


def get_all(access_token: str, path: str, key: str | None = None) -> list[dict]:
    """Get every page of a list.

    The key is the field that holds the items, if they are inside one.
    """
    items = []
    url: str | None = f"https://api.github.com{path}?per_page=100"
    while url:
        response = get(access_token, url)
        data = response.json()
        items += data[key] if key else data
        # GitHub links to the next page until the last one
        url = response.links.get("next", {}).get("url")
    return items
