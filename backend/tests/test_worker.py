from datetime import UTC, datetime, timedelta

import pytest

import worker
from encryption import encrypt
from models import Analysis, User


@pytest.fixture
def analysis(db, monkeypatch):
    # The job uses the test database instead of opening its own connection
    monkeypatch.setattr("worker.SessionLocal", lambda: db)
    monkeypatch.setattr("worker.get_commits", lambda *args: ("head-sha", "base-sha"))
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
    analysis = Analysis(user_id=user.id, repo="octocat/hello", pull_number=1)
    db.add(analysis)
    db.commit()
    assert analysis.status == "queued"
    return analysis


def test_analysis_completes(db, monkeypatch, analysis):
    analysis_id = analysis.id
    downloads = []

    def download_code(access_token, repo, commit, folder):
        assert db.get_one(Analysis, analysis_id).status == "running"
        folder.mkdir()
        downloads.append((access_token, repo, commit, folder))

    monkeypatch.setattr("worker.download_code", download_code)

    worker.run_analysis(analysis_id)

    analysis = db.get_one(Analysis, analysis_id)
    assert analysis.status == "completed"
    assert analysis.head_commit == "head-sha"
    assert analysis.merge_base == "base-sha"
    assert [download[:3] for download in downloads] == [
        ("access-123", "octocat/hello", "head-sha"),
        ("access-123", "octocat/hello", "base-sha"),
    ]
    # The temporary files are gone
    assert not downloads[0][3].parent.exists()


def test_analysis_fails(db, monkeypatch, analysis):
    analysis_id = analysis.id
    folders = []

    def download_code(access_token, repo, commit, folder):
        folder.mkdir()
        (folder / "main.py").write_text("")
        folders.append(folder)
        raise ValueError("Something broke")

    monkeypatch.setattr("worker.download_code", download_code)

    with pytest.raises(ValueError):
        worker.run_analysis(analysis_id)

    assert db.get_one(Analysis, analysis_id).status == "failed"
    assert not folders[0].parent.exists()
