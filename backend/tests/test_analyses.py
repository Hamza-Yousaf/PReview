import pytest
from fastapi.testclient import TestClient
from kombu.exceptions import OperationalError
from sqlalchemy import select

from auth import get_access_token, get_current_user
from main import app
from models import Analysis, User

URL = "/repos/octocat/hello/pulls/1/analyses"


def add_user(db, github_id):
    user = User(github_id=github_id, username="octocat", avatar_url="")
    db.add(user)
    db.commit()
    return user


@pytest.fixture
def client(db, monkeypatch):
    user = add_user(db, 1)
    # The db fixture clears these at the end
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_access_token] = lambda: "token"
    monkeypatch.setattr("analyses.get_commits", lambda *args: ("head-sha", "base-sha"))
    return TestClient(app)


@pytest.fixture
def queued(monkeypatch):
    ids = []
    monkeypatch.setattr("analyses.run_analysis.delay", ids.append)
    return ids


def finish(db, status):
    db.scalar(select(Analysis)).status = status
    db.commit()


def test_start_analysis(client, db, queued):
    response = client.post(URL)

    analysis = db.scalar(select(Analysis))
    assert response.status_code == 202
    assert response.json() == {
        "id": analysis.id,
        "status": "queued",
        "head_commit": "head-sha",
        "failed_analyzers": [],
    }
    assert analysis.merge_base == "base-sha"
    assert queued == [analysis.id]


@pytest.mark.parametrize("status", ["queued", "running"])
def test_one_analysis_at_a_time(client, db, queued, status):
    client.post(URL)
    finish(db, status)

    response = client.post(URL)

    assert response.status_code == 409
    assert len(queued) == 1


def test_other_pull_requests_are_not_blocked(client, queued):
    client.post(URL)

    assert client.post("/repos/octocat/hello/pulls/2/analyses").status_code == 202
    assert client.post("/repos/octocat/other/pulls/1/analyses").status_code == 202


@pytest.mark.parametrize("status", ["completed", "partial", "failed"])
def test_same_commit_can_be_analyzed_again(client, db, queued, status):
    first = client.post(URL).json()
    finish(db, status)

    second = client.post(URL).json()

    assert second["id"] != first["id"]
    assert second["head_commit"] == first["head_commit"]
    # The old one is unchanged
    assert db.get_one(Analysis, first["id"]).status == status


def test_queue_down(client, db, monkeypatch):
    def delay(analysis_id):
        raise OperationalError

    monkeypatch.setattr("analyses.run_analysis.delay", delay)

    assert client.post(URL).status_code == 503
    assert db.scalar(select(Analysis)).status == "failed"


def test_latest_analysis(client, db, queued):
    assert client.get(f"{URL}/latest").json() is None

    client.post(URL)
    finish(db, "completed")
    second = client.post(URL).json()

    assert client.get(f"{URL}/latest").json() == second


def test_latest_analysis_names_failed_analyzers(client, db, queued):
    client.post(URL)
    db.scalar(select(Analysis)).failed_analyzers = ["Semgrep"]
    finish(db, "partial")

    latest = client.get(f"{URL}/latest").json()

    assert latest["status"] == "partial"
    assert latest["failed_analyzers"] == ["Semgrep"]


def test_latest_analysis_hides_other_users(client, db, queued):
    client.post(URL)
    other = add_user(db, 2)
    app.dependency_overrides[get_current_user] = lambda: other

    assert client.get(f"{URL}/latest").json() is None


def test_login_is_required(db):
    client = TestClient(app)

    assert client.post(URL).status_code == 401
    assert client.get(f"{URL}/latest").status_code == 401
