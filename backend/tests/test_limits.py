import subprocess
import sys
import time

import httpx
import psutil
import pytest
from celery.signals import worker_init
from fastapi.testclient import TestClient
from sqlalchemy import select

import worker
from main import app
from models import Analysis, Finding, User
from routes.auth import get_access_token, get_current_user

URL = "/repos/octocat/hello/pulls/1/analyses"
API = "https://api.github.com/repos/octocat/hello"


@pytest.fixture
def client(db):
    db.add(User(github_id=2, username="octocat", avatar_url=""))
    db.commit()
    query = select(User).where(User.github_id == 2)
    # The db fixture clears these at the end
    app.dependency_overrides[get_current_user] = lambda: db.scalars(query).one()
    app.dependency_overrides[get_access_token] = lambda: "token"
    return TestClient(app)


@pytest.fixture
def queued(monkeypatch):
    ids = []
    monkeypatch.setattr("routes.analyses.run_analysis.delay", ids.append)
    return ids


def fake_pull(monkeypatch, changed_files):
    """Fake a pull request of the given size and collect the requested URLs."""
    urls = []
    responses = {
        f"{API}/pulls/1": {
            "base": {"sha": "base"},
            "head": {"sha": "head"},
            "changed_files": changed_files,
        },
        f"{API}/compare/base...head": {"merge_base_commit": {"sha": "split"}},
    }

    def get(url, **kwargs):
        urls.append(url)
        return httpx.Response(200, json=responses[url])

    monkeypatch.setattr("github.httpx.get", get)
    return urls


def test_too_many_files_are_refused(client, db, queued, monkeypatch):
    urls = fake_pull(monkeypatch, 301)

    response = client.post(URL)

    assert response.status_code == 422
    assert "301" in response.json()["detail"]
    assert "300" in response.json()["detail"]
    # Nothing was started
    assert urls == [f"{API}/pulls/1"]
    assert db.scalars(select(Analysis)).all() == []
    assert queued == []


def test_the_largest_allowed_size(client, queued, monkeypatch):
    fake_pull(monkeypatch, 300)

    assert client.post(URL).status_code == 202
    assert len(queued) == 1


def works(code):
    return [
        Finding(
            rule="rule",
            severity="High",
            category="Bug",
            message="Something is wrong",
            file="main.py",
            start_line=1,
            end_line=1,
            snippet="",
        )
    ]


@pytest.fixture
def analyze(db, monkeypatch, analysis):
    """Run an analysis with a limit of one second for each analyzer."""
    analysis_id = analysis.id

    def analyze(**analyzers):
        def download_code(access_token, repo, commit, files, folder):
            folder.mkdir()
            (folder / "main.py").write_text("code\n")
            return folder

        files = [("main.py", "main.py")]
        monkeypatch.setattr("worker.get_changed_files", lambda *args: files)
        monkeypatch.setattr("worker.download_code", download_code)
        monkeypatch.setattr("worker.ANALYZERS", analyzers)
        monkeypatch.setattr("worker.ANALYZER_TIMEOUT", 1)
        worker.run_analysis(analysis_id)
        return db.get_one(Analysis, analysis_id)

    return analyze


def test_the_limit_is_five_minutes():
    assert worker.ANALYZER_TIMEOUT == 300


def test_slow_analyzer_makes_the_analysis_partial(analyze, db):
    def slow(code):
        time.sleep(20)

    start = time.monotonic()
    analysis = analyze(Semgrep=slow, Lizard=works)

    assert time.monotonic() - start < 10
    assert analysis.status == "partial"
    assert analysis.failed_analyzers == ["Semgrep"]
    assert db.scalars(select(Finding)).one().category == "Bug"


def test_both_versions_share_the_limit(analyze):
    def slow(code):
        time.sleep(0.7)
        return []

    assert analyze(Semgrep=slow, Lizard=works).failed_analyzers == ["Semgrep"]


def test_each_analyzer_has_its_own_limit(analyze):
    def slow(code):
        time.sleep(0.3)
        return []

    analysis = analyze(Semgrep=slow, Lizard=slow, Other=slow)

    assert analysis.status == "completed"


def test_the_limit_ends_with_the_analyzer(analyze):
    assert analyze(Semgrep=works).status == "completed"
    # Would be interrupted here if the limit was still active
    time.sleep(1.2)


def test_analyzer_cannot_ignore_the_limit(analyze):
    # Lizard skips files that cause an OSError, and TimeoutError is one
    def slow(code):
        try:
            time.sleep(20)
        except OSError:
            pass
        return []

    assert analyze(Semgrep=slow, Lizard=works).failed_analyzers == ["Semgrep"]


def test_stops_every_process_of_the_analyzer(analyze, tmp_path):
    # Semgrep also starts another process that does the work
    pid_file = tmp_path / "pid"
    script = (
        "import pathlib, subprocess, sys\n"
        "child = subprocess.Popen(['sleep', '20'])\n"
        "pathlib.Path(sys.argv[1]).write_text(str(child.pid))\n"
        "child.wait()\n"
    )

    def slow(code):
        subprocess.run([sys.executable, "-c", script, str(pid_file)], check=True)

    assert analyze(Semgrep=slow, Lizard=works).failed_analyzers == ["Semgrep"]

    pid = int(pid_file.read_text())
    # A stopped process can stay listed as a zombie until its parent notices
    assert (
        not psutil.pid_exists(pid)
        or psutil.Process(pid).status() == psutil.STATUS_ZOMBIE
    )


def test_restart_fails_running_analyses(db, analysis, client, queued, monkeypatch):
    fake_pull(monkeypatch, 1)
    analysis_id = analysis.id
    analysis.status = "running"
    db.commit()

    # Celery sends this when the worker starts
    worker_init.send(sender=None)

    db.expire_all()
    assert db.get_one(Analysis, analysis_id).status == "failed"
    assert client.post(URL).status_code == 202


# Queued jobs are still in Redis, so the worker will get to them
@pytest.mark.parametrize("status", ["queued", "completed", "partial", "failed"])
def test_restart_leaves_other_analyses_alone(db, analysis, status):
    analysis_id = analysis.id
    analysis.status = status
    db.commit()

    worker_init.send(sender=None)

    db.expire_all()
    assert db.get_one(Analysis, analysis_id).status == status
