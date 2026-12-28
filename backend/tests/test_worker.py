from fastapi import HTTPException
from sqlalchemy import select

import worker
from analysis.lizard_analyzer import run_lizard
from analysis.osv_analyzer import run_osv_scanner
from analysis.semgrep_analyzer import run_semgrep
from models import Analysis, Finding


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
        (folder / f"{folder.name}.py").write_text("")
        downloads.append((access_token, repo, commit, files, folder))
        return folder

    def run_analyzer(code):
        analyzed.append(code.name)
        return [make_finding(f"{code.name}.py")]

    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr("worker.ANALYZERS", {"Semgrep": run_analyzer})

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


def test_saves_findings_from_every_analyzer(db, monkeypatch, analysis):
    def download_code(access_token, repo, commit, files, folder):
        folder.mkdir()
        (folder / "main.py").write_text("")
        return folder

    second = make_finding()
    second.category = "Complexity"
    monkeypatch.setattr("worker.get_changed_files", lambda *args: [(None, "main.py")])
    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr(
        "worker.ANALYZERS",
        {"Semgrep": lambda code: [make_finding()], "Lizard": lambda code: [second]},
    )

    worker.run_analysis(analysis.id)

    findings = db.scalars(select(Finding)).all()
    assert {finding.category for finding in findings} == {"Security", "Complexity"}
    assert all(finding.introduced for finding in findings)


def test_uses_every_analyzer():
    assert worker.ANALYZERS == {
        "Semgrep": run_semgrep,
        "Lizard": run_lizard,
        "OSV-Scanner": run_osv_scanner,
    }


def test_skips_a_version_without_files(db, monkeypatch, analysis):
    commits = []

    def download_code(access_token, repo, commit, files, folder):
        commits.append(commit)
        return folder

    monkeypatch.setattr("worker.get_changed_files", lambda *args: [(None, "added.py")])
    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr("worker.ANALYZERS", {"Semgrep": lambda code: []})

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

    worker.run_analysis(analysis_id)

    failed = db.get_one(Analysis, analysis_id)
    assert failed.status == "failed"
    # The details are only in the logs
    assert failed.error
    assert "Something broke" not in failed.error
    assert not folders[0].parent.exists()


def test_failed_analysis_says_what_github_said(db, monkeypatch, analysis):
    analysis_id = analysis.id

    def get_changed_files(*args):
        raise HTTPException(429, "GitHub's rate limit was reached.")

    monkeypatch.setattr("worker.get_changed_files", get_changed_files)

    worker.run_analysis(analysis_id)

    failed = db.get_one(Analysis, analysis_id)
    assert failed.status == "failed"
    assert failed.error == "GitHub's rate limit was reached."


def test_analysis_fails_when_findings_cannot_be_saved(db, monkeypatch, analysis):
    analysis_id = analysis.id
    bad_finding = make_finding()
    # Keeps it from being combined with the other finding
    bad_finding.category = "Bug"
    # The database requires a message
    bad_finding.message = None

    def download_code(access_token, repo, commit, files, folder):
        folder.mkdir()
        (folder / "main.py").write_text("")
        return folder

    monkeypatch.setattr("worker.download_code", download_code)
    monkeypatch.setattr(
        "worker.ANALYZERS", {"Semgrep": lambda code: [make_finding(), bad_finding]}
    )

    worker.run_analysis(analysis_id)

    assert db.get_one(Analysis, analysis_id).status == "failed"
    assert db.scalars(select(Finding)).all() == []
