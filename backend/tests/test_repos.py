import pytest
from fastapi.testclient import TestClient

from main import app
from routes.auth import get_access_token


@pytest.fixture
def client():
    app.dependency_overrides[get_access_token] = lambda: "token"
    yield TestClient(app)
    app.dependency_overrides.clear()


def fake_github(monkeypatch, lists):
    monkeypatch.setattr("github.get_all", lambda token, path, key: lists[path])


def test_repos_from_every_installation(client, monkeypatch):
    fake_github(
        monkeypatch,
        {
            "/user/installations": [
                {"id": 1, "suspended_at": None},
                {"id": 2, "suspended_at": None},
                {"id": 3, "suspended_at": "2026-01-01T00:00:00Z"},
            ],
            "/user/installations/1/repositories": [
                {"id": 10, "full_name": "octocat/website", "private": True},
            ],
            "/user/installations/2/repositories": [
                {"id": 20, "full_name": "Acme/api", "private": False},
            ],
        },
    )

    assert client.get("/repos").json()["repos"] == [
        {"full_name": "Acme/api", "private": False},
        {"full_name": "octocat/website", "private": True},
    ]


def test_app_not_installed(client, monkeypatch):
    fake_github(monkeypatch, {"/user/installations": []})

    data = client.get("/repos").json()

    assert data["repos"] == []
    assert data["install_url"].startswith("https://github.com/apps/")
