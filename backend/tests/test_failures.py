import subprocess

import pytest
from sqlalchemy import select

import worker
from models import Analysis, Finding


def works(category):
    """Return an analyzer that finds one problem in each version."""

    def run(code):
        return [
            Finding(
                rule=f"{category}-rule",
                severity="High",
                category=category,
                message="Something is wrong",
                file="main.py",
                start_line=1,
                end_line=1,
                snippet="",
            )
        ]

    return run


def fails(code):
    raise subprocess.CalledProcessError(2, "analyzer")


def fails_on(version):
    """Return an analyzer that only fails before or after the pull request."""

    def run(code):
        return fails(code) if code.name == version else works("Security")(code)

    return run


@pytest.fixture
def analyze(db, monkeypatch, analysis):
    """Run an analysis with the given analyzers and return it with its findings."""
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
        worker.run_analysis(analysis_id)
        return db.get_one(Analysis, analysis_id), db.scalars(select(Finding)).all()

    return analyze


def test_every_analyzer_works(analyze):
    analysis, findings = analyze(Semgrep=works("Security"), Lizard=works("Bug"))

    assert analysis.status == "completed"
    assert analysis.failed_analyzers == []
    assert len(findings) == 2


def test_first_one_fails(analyze):
    analysis, [finding] = analyze(Semgrep=fails, Lizard=works("Bug"))

    assert analysis.status == "partial"
    assert analysis.failed_analyzers == ["Semgrep"]
    assert finding.category == "Bug"
    assert finding.introduced is False


def test_last_one_fails(analyze):
    analysis, [finding] = analyze(Semgrep=works("Security"), Lizard=fails)

    assert analysis.status == "partial"
    assert analysis.failed_analyzers == ["Lizard"]
    assert finding.category == "Security"


# With only one version, old problems could look new
@pytest.mark.parametrize("version", ["before", "after"])
def test_failure_in_one_version_drops_both(analyze, version):
    analysis, findings = analyze(Semgrep=fails_on(version), Lizard=works("Bug"))

    assert analysis.status == "partial"
    assert analysis.failed_analyzers == ["Semgrep"]
    assert [finding.category for finding in findings] == ["Bug"]


def test_partial_without_findings(analyze):
    analysis, findings = analyze(Semgrep=fails, Lizard=lambda code: [])

    assert analysis.status == "partial"
    assert analysis.failed_analyzers == ["Semgrep"]
    assert findings == []


def test_all_of_them_fail(analyze):
    analysis, findings = analyze(Semgrep=fails, Lizard=fails)

    assert analysis.status == "failed"
    assert analysis.failed_analyzers == ["Semgrep", "Lizard"]
    assert findings == []


def test_complexity_comparison_fails(analyze, monkeypatch):
    # Measuring the scores is part of Lizard's work
    def get_scores(*args):
        raise ValueError("Something broke")

    monkeypatch.setattr("worker.get_scores", get_scores)

    analysis, [finding] = analyze(Semgrep=works("Security"), Lizard=works("Bug"))

    assert analysis.status == "partial"
    assert analysis.failed_analyzers == ["Lizard"]
    assert finding.category == "Security"


def test_failure_is_logged(analyze, caplog):
    analyze(Semgrep=fails, Lizard=works("Bug"))

    [record] = [record for record in caplog.records if record.levelname == "ERROR"]
    assert "Semgrep" in record.getMessage()
    # Includes the details of the error
    assert record.exc_info


def test_download_failure_names_no_analyzer(db, monkeypatch, analysis):
    analysis_id = analysis.id

    def download_code(*args):
        raise ValueError("Something broke")

    monkeypatch.setattr("worker.download_code", download_code)

    with pytest.raises(ValueError):
        worker.run_analysis(analysis_id)

    analysis = db.get_one(Analysis, analysis_id)
    assert analysis.status == "failed"
    assert analysis.failed_analyzers == []
