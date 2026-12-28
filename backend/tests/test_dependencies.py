import json

import pytest
from sqlalchemy import select

import worker
from models import Finding


def fake_osv_scanner(code):
    """Report two vulnerabilities for every package in a lockfile."""
    return [
        Finding(
            rule=rule,
            severity="High",
            category="Dependency",
            message="Bad merge",
            package=package.split("@")[0],
            version=package.split("@")[1],
            file=path.relative_to(code).as_posix(),
            start_line=1,
            end_line=1,
            snippet="",
        )
        for path in sorted(code.rglob("*.json"))
        for package in json.loads(path.read_text())
        for rule in ["GHSA-1", "GHSA-2"]
    ]


@pytest.fixture
def analyze(db, monkeypatch, analysis):
    """Analyze a change to a lockfile and return which findings it introduced."""

    def analyze(before, after, old_name="package-lock.json"):
        packages = {"base-sha": before, "head-sha": after}

        def download_code(access_token, repo, commit, files, folder):
            folder.mkdir()
            for name in files:
                (folder / name).write_text(json.dumps(packages[commit], indent=2))
            return folder

        files = [(old_name, "package-lock.json")]
        monkeypatch.setattr("worker.get_changed_files", lambda *args: files)
        monkeypatch.setattr("worker.download_code", download_code)
        monkeypatch.setattr("worker.ANALYZERS", {"OSV-Scanner": fake_osv_scanner})
        worker.run_analysis(analysis.id)
        return sorted(
            (f"{finding.package}@{finding.version}", finding.rule, finding.introduced)
            for finding in db.scalars(select(Finding))
        )

    return analyze


def test_added_package_is_introduced(analyze):
    # Both packages have two vulnerabilities, and none of them are combined
    assert analyze(["a@1"], ["a@1", "b@1"]) == [
        ("a@1", "GHSA-1", False),
        ("a@1", "GHSA-2", False),
        ("b@1", "GHSA-1", True),
        ("b@1", "GHSA-2", True),
    ]


def test_another_vulnerable_version_is_introduced(analyze):
    assert analyze(["a@1"], ["a@2"]) == [
        ("a@2", "GHSA-1", True),
        ("a@2", "GHSA-2", True),
    ]


def test_other_changes_to_the_file_introduce_nothing(analyze):
    findings = analyze(["a@1", "b@1"], ["b@1"])

    assert [introduced for *_, introduced in findings] == [False, False]


def test_renamed_lockfile(analyze):
    findings = analyze(["a@1"], ["a@1"], old_name="old.json")

    assert [introduced for *_, introduced in findings] == [False, False]
