from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from kombu.exceptions import OperationalError
from sqlalchemy import event, select

from main import app
from models import Analysis, Finding, User
from routes.auth import get_access_token, get_current_user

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
    monkeypatch.setattr("routes.analyses.get_commits", lambda *args: ("head-sha", "base-sha"))
    return TestClient(app)


@pytest.fixture
def queued(monkeypatch):
    ids = []
    monkeypatch.setattr("routes.analyses.run_analysis.delay", ids.append)
    return ids


def finish(db, status):
    db.scalar(select(Analysis)).status = status
    db.commit()


def add_finding(db, analysis_id, introduced):
    db.add(
        Finding(
            analysis_id=analysis_id,
            rule="sql-injection",
            severity="High",
            category="Security",
            message="User input in a query",
            file="main.py",
            start_line=1,
            end_line=1,
            snippet="",
            introduced=introduced,
        )
    )
    db.commit()


def test_start_analysis(client, db, queued):
    response = client.post(URL)

    analysis = db.scalar(select(Analysis))
    assert response.status_code == 202
    created_at = datetime.fromisoformat(response.json()["created_at"])
    assert datetime.now(UTC) - created_at < timedelta(minutes=1)
    assert response.json() == {
        "id": analysis.id,
        "created_at": response.json()["created_at"],
        "status": "queued",
        "head_commit": "head-sha",
        "failed_analyzers": [],
        "error": None,
        "findings": 0,
        "introduced": 0,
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

    monkeypatch.setattr("routes.analyses.run_analysis.delay", delay)

    assert client.post(URL).status_code == 503
    assert db.scalar(select(Analysis)).status == "failed"


def test_lists_every_analysis_newest_first(client, db, queued):
    assert client.get(URL).json() == []

    first = client.post(URL).json()
    finish(db, "completed")
    second = client.post(URL).json()

    assert client.get(URL).json() == [second, {**first, "status": "completed"}]


def test_list_names_failed_analyzers(client, db, queued):
    client.post(URL)
    db.scalar(select(Analysis)).failed_analyzers = ["Semgrep"]
    finish(db, "partial")

    [analysis] = client.get(URL).json()

    assert analysis["status"] == "partial"
    assert analysis["failed_analyzers"] == ["Semgrep"]


def test_list_counts_findings(client, db, queued):
    first = client.post(URL).json()
    finish(db, "completed")
    second = client.post(URL).json()
    for introduced in [True, True, False]:
        add_finding(db, first["id"], introduced)
    add_finding(db, second["id"], False)

    counts = [(a["findings"], a["introduced"]) for a in client.get(URL).json()]

    assert counts == [(1, 0), (3, 2)]


def test_list_has_no_introduced_count_without_matching(client, db, queued):
    analysis = client.post(URL).json()
    add_finding(db, analysis["id"], None)

    [analysis] = client.get(URL).json()

    assert analysis["findings"] == 1
    assert analysis["introduced"] is None


def test_list_includes_analyses_without_a_date(client, db, queued):
    client.post(URL)
    db.scalar(select(Analysis)).created_at = None
    db.commit()

    [analysis] = client.get(URL).json()

    assert analysis["created_at"] is None


def test_list_uses_one_query(client, db, queued):
    for _ in range(3):
        client.post(URL)
        for analysis in db.scalars(select(Analysis)):
            analysis.status = "completed"
        db.commit()
    queries = []
    connection = db.connection()

    def count(conn, cursor, statement, *args):
        if "FROM analyses" in statement:
            queries.append(statement)

    event.listen(connection, "before_cursor_execute", count)
    analyses = client.get(URL).json()
    event.remove(connection, "before_cursor_execute", count)

    assert len(analyses) == 3
    assert len(queries) == 1


def test_list_hides_other_pull_requests(client, queued):
    client.post(URL)

    assert client.get("/repos/octocat/hello/pulls/2/analyses").json() == []
    assert client.get("/repos/octocat/other/pulls/1/analyses").json() == []


def test_list_hides_other_users(client, db, queued):
    client.post(URL)
    other = add_user(db, 2)
    app.dependency_overrides[get_current_user] = lambda: other

    assert client.get(URL).json() == []


def test_login_is_required(db):
    client = TestClient(app)

    assert client.post(URL).status_code == 401
    assert client.get(URL).status_code == 401
