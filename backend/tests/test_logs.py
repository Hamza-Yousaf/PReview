import json
import logging

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import NoResultFound

import worker
from logs import JsonFormatter, current_analysis
from main import app
from models import Analysis, Finding, User
from routes.auth import get_access_token, get_current_user

CODE = "password = 'code-from-the-repo'"


@pytest.fixture
def lines(caplog):
    """Return a function that gives the log lines written so far."""
    caplog.set_level(logging.INFO)
    caplog.handler.setFormatter(JsonFormatter())
    return lambda: [json.loads(line) for line in caplog.text.splitlines()]


@pytest.fixture
def client(db, monkeypatch):
    user = User(github_id=2, username="octocat", avatar_url="")
    db.add(user)
    db.commit()
    # The db fixture clears these at the end
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_access_token] = lambda: "token"
    monkeypatch.setattr("routes.analyses.get_commits", lambda *args: ("head", "base"))
    monkeypatch.setattr("routes.analyses.run_analysis.delay", lambda analysis_id: None)
    return TestClient(app)


def download_code(access_token, repo, commit, files, folder):
    folder.mkdir()
    (folder / "main.py").write_text(CODE)
    return folder


def make_finding(**changes):
    values = {
        "rule": "rule",
        "severity": "High",
        "category": "Bug",
        "message": "Something is wrong",
        "file": "main.py",
        "start_line": 1,
        "end_line": 1,
        "snippet": CODE,
    }
    return Finding(**{**values, **changes})


def test_line_format(lines):
    logging.getLogger("test").warning("Hello %s", "world")

    [line] = lines()
    assert line["level"] == "WARNING"
    assert line["logger"] == "test"
    assert line["message"] == "Hello world"
    assert line["analysis_id"] is None
    assert line["time"]
    assert "error" not in line


def test_errors_include_their_cause(lines):
    try:
        try:
            raise ValueError("the cause")
        except ValueError:
            raise HTTPException(502, "the result")
    except HTTPException:
        logging.getLogger("test").exception("Failed")

    # Still a single line, so searching for an analysis finds all of it
    [line] = lines()
    assert "ValueError: the cause" in line["error"]
    assert "the result" in line["error"]
    assert "test_logs.py" in line["error"]


@pytest.mark.parametrize(
    "secret",
    [
        "ghu_abc123DEF456",
        "ghr_abc123DEF456",
        "ghs_abc.123-DEF_456",
        "github_pat_abc123_DEF456",
        "Bearer abc123",
        "https://codeload.github.com/a/b/zip?token=ABC123&x=1",
    ],
)
def test_tokens_are_hidden(lines, caplog, secret):
    try:
        raise ValueError(f"Failed with {secret}")
    except ValueError:
        logging.getLogger("test").exception("Used %s", secret)

    assert "123" not in caplog.text
    [line] = lines()
    assert "ValueError: Failed with" in line["error"]


def test_starting_an_analysis_logs_its_id(client, lines):
    analysis_id = client.post("/repos/octocat/hello/pulls/1/analyses").json()["id"]

    assert analysis_id in [line["analysis_id"] for line in lines()]


def test_requests_for_an_analysis_log_its_id(client, lines):
    client.get("/analyses/999999/findings?file=secret.py")

    [line] = [line for line in lines() if line["logger"] == "logs"]
    assert line["analysis_id"] == 999999
    assert "GET /analyses/999999/findings" in line["message"]
    assert "404" in line["message"]
    # Such as the code that GitHub adds to the URL after a login
    assert "secret" not in line["message"]


def test_requests_do_not_share_the_id(client, lines):
    client.get("/analyses/999999/findings")
    client.get("/missing")

    assert lines()[-1]["analysis_id"] is None


def test_uvicorn_does_not_log_urls():
    assert not logging.getLogger("uvicorn.access").isEnabledFor(logging.INFO)


def test_unexpected_errors_are_logged(client, monkeypatch, lines):
    def get(*args, **kwargs):
        raise ValueError("internal details")

    monkeypatch.setattr("routes.pulls.github.get", get)

    client.get("/repos/octocat/website/pulls")

    [line] = [line for line in lines() if line["level"] == "ERROR"]
    assert "ValueError: internal details" in line["error"]


def test_the_cause_of_a_github_error_is_logged(client, monkeypatch, lines):
    def get(url, **kwargs):
        raise httpx.ConnectError("no route to host")

    monkeypatch.setattr("github.httpx.get", get)

    assert client.get("/repos/octocat/website/pulls").status_code == 502

    [line] = [line for line in lines() if line["level"] == "ERROR"]
    assert "no route to host" in line["error"]


def test_every_line_of_a_run_has_its_id(db, monkeypatch, analysis, lines):
    def fails(code):
        raise ValueError("Something broke")

    analysis_id = analysis.id
    files = [("main.py", "main.py")]
    monkeypatch.setattr("worker.get_changed_files", lambda *args: files)
    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr(
        "worker.ANALYZERS", {"Semgrep": fails, "Lizard": lambda code: [make_finding()]}
    )

    worker.run_analysis(analysis_id)

    # The start, the failed analyzer and the result
    assert len(lines()) >= 3
    assert {line["analysis_id"] for line in lines()} == {analysis_id}
    assert "partial" in lines()[-1]["message"]
    # The next job starts without it
    assert current_analysis.get() is None


def test_a_run_that_cannot_start_logs_its_id(db, monkeypatch, lines):
    monkeypatch.setattr("worker.SessionLocal", lambda: db)

    with pytest.raises(NoResultFound):
        worker.run_analysis(999999)

    [line] = lines()
    assert line["analysis_id"] == 999999
    assert "NoResultFound" in line["error"]
    assert current_analysis.get() is None


def test_database_errors_hide_the_code(db, monkeypatch, analysis, lines, caplog):
    # PostgreSQL adds the whole row to this error
    bad = make_finding(message=None)
    files = [("main.py", "main.py")]
    monkeypatch.setattr("worker.get_changed_files", lambda *args: files)
    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr("worker.ANALYZERS", {"Semgrep": lambda code: [bad]})

    worker.run_analysis(analysis.id)

    assert "code-from-the-repo" not in caplog.text
    [line] = [line for line in lines() if line["level"] == "ERROR"]
    # It still says what went wrong
    assert "IntegrityError" in line["error"]
    assert 'null value in column "message"' in line["error"]


def test_invalid_responses_hide_the_code(client, db, lines, caplog):
    url = "/repos/octocat/hello/pulls/1/analyses"
    analysis_id = client.post(url).json()["id"]
    finding = make_finding(analysis_id=analysis_id)
    db.add(finding)
    db.commit()
    # FastAPI adds the whole value to its error
    finding.other_messages = {"text": CODE}

    with db.no_autoflush:
        response = client.get(f"/analyses/{analysis_id}/findings")
    db.rollback()

    assert response.status_code == 500
    assert "code-from-the-repo" not in caplog.text
    [line] = [line for line in lines() if line["level"] == "ERROR"]
    assert "ResponseValidationError" in line["error"]


def test_interrupted_analyses_are_logged(db, analysis, lines):
    analysis_id = analysis.id
    analysis.status = "running"
    db.commit()

    worker.fail_interrupted_analyses()

    assert [line["analysis_id"] for line in lines()] == [analysis_id]
    db.expire_all()
    assert "worker" in db.scalar(select(Analysis.error))
