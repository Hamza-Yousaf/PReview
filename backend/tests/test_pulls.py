import httpx
import pytest
from fastapi.testclient import TestClient

from main import app
from routes.auth import get_access_token

PULL = {
    "number": 5,
    "title": "Add search",
    "user": {"login": "octocat"},
    "head": {"ref": "search", "sha": "abc123"},
    "state": "open",
    "merged_at": None,
    "updated_at": "2026-01-02T00:00:00Z",
}


@pytest.fixture
def client():
    app.dependency_overrides[get_access_token] = lambda: "token"
    yield TestClient(app)
    app.dependency_overrides.clear()


def fake_github(monkeypatch, pulls, headers=None):
    urls = []

    def get(url, **kwargs):
        urls.append(httpx.URL(url))
        return httpx.Response(200, json=pulls, headers=headers)

    monkeypatch.setattr("github.httpx.get", get)
    return urls


def test_open_pulls_by_default(client, monkeypatch):
    urls = fake_github(monkeypatch, [PULL])

    response = client.get("/repos/octocat/website/pulls")

    assert response.json() == {
        "pulls": [
            {
                "number": 5,
                "title": "Add search",
                "author": "octocat",
                "branch": "search",
                "status": "open",
                "updated_at": "2026-01-02T00:00:00Z",
            }
        ],
        "has_next": False,
    }
    assert urls[0].path == "/repos/octocat/website/pulls"
    assert urls[0].params["state"] == "open"
    assert urls[0].params["page"] == "1"


def test_filter_and_page_are_sent_to_github(client, monkeypatch):
    next_link = '<https://api.github.com/next>; rel="next"'
    urls = fake_github(monkeypatch, [], {"Link": next_link})

    response = client.get("/repos/octocat/website/pulls?state=closed&page=2")

    assert response.json()["has_next"] is True
    assert urls[0].params["state"] == "closed"
    assert urls[0].params["page"] == "2"


def test_merged_and_closed_are_told_apart(client, monkeypatch):
    closed = {**PULL, "state": "closed"}
    merged = {**closed, "merged_at": "2026-01-02T00:00:00Z"}
    fake_github(monkeypatch, [merged, closed])

    pulls = client.get("/repos/octocat/website/pulls?state=closed").json()["pulls"]

    assert [pull["status"] for pull in pulls] == ["merged", "closed"]


def test_deleted_author(client, monkeypatch):
    fake_github(monkeypatch, [{**PULL, "user": None}])

    pulls = client.get("/repos/octocat/website/pulls").json()["pulls"]

    assert pulls[0]["author"] == "ghost"


def test_pull_with_commits(client, monkeypatch):
    path = "https://api.github.com/repos/octocat/website/pulls/5"
    responses = {
        path: {
            **PULL,
            "body": "Adds a **search** box",
            "base": {"ref": "main"},
            "html_url": "https://github.com/octocat/website/pull/5",
        },
        f"{path}/commits?per_page=100": [
            {
                "sha": "abc123",
                "commit": {
                    "message": "Add search box\n\nMore details",
                    "author": {"name": "Octo Cat"},
                },
                "html_url": "https://github.com/octocat/website/commit/abc123",
            }
        ],
    }
    monkeypatch.setattr(
        "github.httpx.get",
        lambda url, **kwargs: httpx.Response(200, json=responses[url]),
    )

    response = client.get("/repos/octocat/website/pulls/5")

    assert response.json() == {
        "number": 5,
        "title": "Add search",
        "description": "Adds a **search** box",
        "author": "octocat",
        "branch": "search",
        "base_branch": "main",
        "status": "open",
        "url": "https://github.com/octocat/website/pull/5",
        "head_commit": "abc123",
        "commits": [
            {
                "sha": "abc123",
                "message": "Add search box",
                "author": "Octo Cat",
                "url": "https://github.com/octocat/website/commit/abc123",
            }
        ],
    }


def test_changed_files(client, monkeypatch):
    counts = {"additions": 0, "deletions": 0}
    urls = fake_github(
        monkeypatch,
        [
            {
                "filename": "new.py",
                "status": "added",
                "additions": 1,
                "deletions": 0,
                "patch": "@@ -0,0 +1 @@\n+hello",
            },
            {"filename": "logo.png", "status": "removed", **counts},
            {
                "filename": "b.py",
                "previous_filename": "a.py",
                "status": "renamed",
                **counts,
            },
        ],
    )

    files = client.get("/repos/octocat/website/pulls/5/files").json()["files"]

    assert urls[0].path == "/repos/octocat/website/pulls/5/files"
    assert files[0] == {
        "name": "new.py",
        "old_name": None,
        "status": "added",
        "additions": 1,
        "deletions": 0,
        "lines": [
            {"type": "header", "old": None, "new": None, "text": "@@ -0,0 +1 @@"},
            {"type": "added", "old": None, "new": 1, "text": "hello"},
        ],
    }
    assert files[1]["status"] == "deleted"
    assert files[1]["lines"] is None
    assert files[2]["old_name"] == "a.py"
