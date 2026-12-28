import httpx
import pytest
from fastapi.testclient import TestClient
from kombu.exceptions import OperationalError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from database import get_db
from main import app
from models import User
from routes.auth import get_access_token, get_current_user

ORIGIN = {"Origin": "http://localhost:5173"}


@pytest.fixture
def client():
    app.dependency_overrides[get_access_token] = lambda: "token"
    yield TestClient(app)
    app.dependency_overrides.clear()


def fake_github(monkeypatch, status, message="Something"):
    monkeypatch.setattr(
        "github.httpx.get",
        lambda url, **kwargs: httpx.Response(status, json={"message": message}),
    )


def check(response, status, retry):
    """Check that an error has the format that every error shares."""
    assert response.status_code == status
    assert response.json().keys() == {"detail", "retry"}
    assert isinstance(response.json()["detail"], str)
    assert response.json()["detail"]
    assert response.json()["retry"] is retry


@pytest.mark.parametrize(
    ("github_status", "message", "status", "retry"),
    [
        (401, "Bad credentials", 401, False),
        (403, "Resource not accessible by integration", 403, False),
        (403, "API rate limit exceeded for user ID 1.", 429, True),
        (404, "Not Found", 404, False),
        (500, "Server error", 502, True),
    ],
)
def test_github_errors(client, monkeypatch, github_status, message, status, retry):
    fake_github(monkeypatch, github_status, message)

    check(client.get("/repos/octocat/website/pulls"), status, retry)


def test_login_is_required(db):
    check(TestClient(app).get("/auth/me"), 401, False)


def test_unknown_address(client):
    check(client.get("/missing"), 404, False)


def test_wrong_method(client):
    response = client.delete("/health")

    check(response, 405, False)
    # Headers of the original error are kept
    assert response.headers["allow"] == "GET"


def test_invalid_values(client):
    response = client.get("/repos/octocat/website/pulls?state=other&page=0")

    check(response, 422, False)
    assert "state" in response.json()["detail"]
    assert "page" in response.json()["detail"]


def test_database_down():
    # Nothing listens on port 1, so the connection fails
    engine = create_engine("postgresql+psycopg://user:hunter2@localhost:1/preview")
    app.dependency_overrides[get_db] = lambda: Session(engine)

    response = TestClient(app).get("/auth/me", headers=ORIGIN)
    app.dependency_overrides.clear()

    check(response, 503, True)
    assert "database" in response.json()["detail"]
    # Without this header, the browser hides the error from the frontend
    assert response.headers["access-control-allow-origin"] == ORIGIN["Origin"]


def test_queue_down(client, db, monkeypatch):
    def delay(analysis_id):
        raise OperationalError("Connection refused")

    user = User(github_id=1, username="octocat", avatar_url="")
    db.add(user)
    db.commit()
    app.dependency_overrides[get_current_user] = lambda: user
    monkeypatch.setattr("routes.analyses.get_commits", lambda *args: ("head", "base"))
    monkeypatch.setattr("routes.analyses.run_analysis.delay", delay)
    url = "/repos/octocat/hello/pulls/1/analyses"

    response = client.post(url)

    check(response, 503, True)
    [analysis] = client.get(url).json()
    assert analysis["status"] == "failed"
    # The reason is still there after reloading the page
    assert analysis["error"] == response.json()["detail"]


def test_unexpected_error_hides_the_details(client, monkeypatch):
    def get(*args, **kwargs):
        raise ValueError("internal details")

    monkeypatch.setattr("routes.pulls.github.get", get)

    response = client.get("/repos/octocat/website/pulls", headers=ORIGIN)

    check(response, 500, True)
    assert "internal details" not in response.text
    assert "Traceback" not in response.text
    assert response.headers["access-control-allow-origin"] == ORIGIN["Origin"]
