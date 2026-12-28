import httpx
import pytest
from fastapi import HTTPException

import github


def fake_response(monkeypatch, status, message):
    monkeypatch.setattr(
        "github.httpx.get",
        lambda url, **kwargs: httpx.Response(status, json={"message": message}),
    )


def test_get_all_follows_pages(monkeypatch):
    first = "https://api.github.com/things?per_page=100"
    second = "https://api.github.com/things?per_page=100&page=2"
    pages = {
        first: httpx.Response(
            200,
            json={"things": [{"id": 1}]},
            headers={"Link": f'<{second}>; rel="next"'},
        ),
        second: httpx.Response(200, json={"things": [{"id": 2}]}),
    }
    monkeypatch.setattr("github.httpx.get", lambda url, **kwargs: pages[url])

    assert github.get_all("token", "/things", "things") == [{"id": 1}, {"id": 2}]


@pytest.mark.parametrize(
    ("github_status", "message", "expected_status"),
    [
        (401, "Bad credentials", 401),
        (403, "API rate limit exceeded for user ID 1.", 429),
        (403, "You have exceeded a secondary rate limit.", 429),
        (429, "Too many requests", 429),
        (403, "Resource not accessible by integration", 403),
        (404, "Not Found", 404),
        (500, "Server error", 502),
    ],
)
def test_github_errors(monkeypatch, github_status, message, expected_status):
    fake_response(monkeypatch, github_status, message)

    with pytest.raises(HTTPException) as error:
        github.get("token", "https://api.github.com/user")

    assert error.value.status_code == expected_status


def test_github_unreachable(monkeypatch):
    def get(url, **kwargs):
        raise httpx.ConnectError("No connection")

    monkeypatch.setattr("github.httpx.get", get)

    with pytest.raises(HTTPException) as error:
        github.get("token", "https://api.github.com/user")

    assert error.value.status_code == 502
