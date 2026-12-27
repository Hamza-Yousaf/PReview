from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

import worker
from encryption import encrypt
from models import Analysis, Finding, User


@pytest.fixture
def analysis(db, monkeypatch):
    # The job uses the test database instead of opening its own connection
    monkeypatch.setattr("worker.SessionLocal", lambda: db)
    user = User(
        github_id=1,
        username="octocat",
        avatar_url="https://example.com/octocat.png",
        encrypted_access_token=encrypt("access-123"),
        encrypted_refresh_token=encrypt("refresh-123"),
        access_token_expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    db.add(user)
    db.flush()
    analysis = Analysis(
        user_id=user.id,
        repo="octocat/hello",
        pull_number=1,
        head_commit="head-sha",
        merge_base="base-sha",
    )
    db.add(analysis)
    db.commit()
    monkeypatch.setattr(
        "worker.get_changed_files",
        lambda *args: [
            ("main.py", "main.py"),
            (None, "added.py"),
            ("deleted.py", None),
            ("old_name.py", "new_name.py"),
        ],
    )
    assert analysis.status == "queued"
    return analysis


def make_finding(file="main.py"):
    return Finding(
        rule="sql-injection",
        severity="High",
        category="Security",
        message="User input in a query",
        file=file,
        start_line=3,
        end_line=4,
        snippet="db.execute(query)",
    )


def test_analysis_completes(db, monkeypatch, analysis):
    analysis_id = analysis.id
    downloads = []
    analyzed = []

    def download_code(access_token, repo, commit, files, folder):
        assert db.get_one(Analysis, analysis_id).status == "running"
        folder.mkdir()
        downloads.append((access_token, repo, commit, files, folder))
        return folder

    def run_semgrep(code):
        analyzed.append(code.name)
        return [make_finding(f"{code.name}.py")]

    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr("worker.run_semgrep", run_semgrep)

    worker.run_analysis(analysis_id)

    assert db.get_one(Analysis, analysis_id).status == "completed"
    old_files = ["main.py", "deleted.py", "old_name.py"]
    new_files = ["main.py", "added.py", "new_name.py"]
    assert [download[:4] for download in downloads] == [
        ("access-123", "octocat/hello", "base-sha", old_files),
        ("access-123", "octocat/hello", "head-sha", new_files),
    ]
    assert analyzed == ["before", "after"]
    # Only the findings after the pull request are saved
    finding = db.scalars(select(Finding)).one()
    assert finding.analysis_id == analysis_id
    assert finding.file == "after.py"
    # The temporary files are gone
    assert not downloads[0][4].parent.exists()


def test_skips_a_version_without_files(db, monkeypatch, analysis):
    commits = []

    def download_code(access_token, repo, commit, files, folder):
        commits.append(commit)
        return folder

    monkeypatch.setattr("worker.get_changed_files", lambda *args: [(None, "added.py")])
    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr("worker.run_semgrep", lambda code: [])

    worker.run_analysis(analysis.id)

    assert commits == ["head-sha"]


def test_analysis_fails(db, monkeypatch, analysis):
    analysis_id = analysis.id
    folders = []

    def download_code(access_token, repo, commit, files, folder):
        folder.mkdir()
        (folder / "main.py").write_text("")
        folders.append(folder)
        raise ValueError("Something broke")

    monkeypatch.setattr("worker.download_code", download_code)

    with pytest.raises(ValueError):
        worker.run_analysis(analysis_id)

    assert db.get_one(Analysis, analysis_id).status == "failed"
    assert not folders[0].parent.exists()


def test_analysis_fails_when_findings_cannot_be_saved(db, monkeypatch, analysis):
    analysis_id = analysis.id
    bad_finding = make_finding()
    # The database requires a message
    bad_finding.message = None

    monkeypatch.setattr("worker.download_code", lambda *args: args[-1])
    monkeypatch.setattr("worker.run_semgrep", lambda code: [make_finding(), bad_finding])

    with pytest.raises(IntegrityError):
        worker.run_analysis(analysis_id)

    assert db.get_one(Analysis, analysis_id).status == "failed"
    assert db.scalars(select(Finding)).all() == []
