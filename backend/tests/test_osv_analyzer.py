import json
import subprocess

import pytest

from osv_analyzer import run_osv_scanner


def make_package(name, version, *groups):
    """Return a package the way OSV-Scanner reports it.

    Each group is one vulnerability: its score, and a summary for each of its IDs.
    """
    return {
        "package": {"name": name, "version": version, "ecosystem": "npm"},
        "vulnerabilities": [
            {"id": id, "summary": summary} if summary else {"id": id}
            for score, summaries in groups
            for id, summary in summaries.items()
        ],
        "groups": [
            {"ids": list(summaries), "max_severity": score}
            for score, summaries in groups
        ],
    }


@pytest.fixture
def scan(monkeypatch, tmp_path):
    """Scan one lockfile, with a fake OSV-Scanner that reports the given packages."""

    def scan(*packages, file="package-lock.json", text="{}"):
        path = tmp_path / file
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        result = {"source": {"path": str(path)}, "packages": packages}
        output = json.dumps({"results": [result]}).encode()
        monkeypatch.setattr(
            "osv_analyzer.subprocess.run",
            lambda command, **kwargs: subprocess.CompletedProcess(command, 1, output),
        )
        return run_osv_scanner(tmp_path)

    return scan


@pytest.fixture
def calls(monkeypatch):
    """Collect the commands that are run, with their environment."""
    calls = []

    def run(command, env, **kwargs):
        calls.append((command, env))
        return subprocess.CompletedProcess(command, 0, b'{"results": []}')

    monkeypatch.setattr("osv_analyzer.subprocess.run", run)
    return calls


def test_finds_a_vulnerable_package(scan):
    package = make_package("lodash", "4.17.11", ("9.1", {"GHSA-1": "Bad merge"}))

    [finding] = scan(package, file="web/package-lock.json")

    assert finding.category == "Dependency"
    assert finding.severity == "Critical"
    assert finding.rule == "GHSA-1"
    assert finding.file == "web/package-lock.json"
    for text in ["lodash", "4.17.11", "Bad merge", "GHSA-1"]:
        assert text in finding.message


def test_each_vulnerability_is_a_finding(scan):
    package = make_package(
        "lodash", "4.17.11", ("9.1", {"GHSA-1": "One"}), ("5.3", {"GHSA-2": "Two"})
    )

    assert [finding.rule for finding in scan(package)] == ["GHSA-1", "GHSA-2"]


def test_ids_of_one_vulnerability_are_one_finding(scan):
    # Python's own advisories often have no summary
    package = make_package("a", "1.0", ("7.5", {"PYSEC-1": None, "GHSA-1": "Bad"}))

    [finding] = scan(package)

    assert "Bad" in finding.message


def test_vulnerability_without_a_summary(scan):
    [finding] = scan(make_package("a", "1.0", ("7.5", {"PYSEC-1": None})))

    assert "PYSEC-1" in finding.message
    assert "None" not in finding.message


@pytest.mark.parametrize(
    ("score", "id", "severity"),
    [
        ("10.0", "GHSA-1", "Critical"),
        ("9.0", "GHSA-1", "Critical"),
        ("8.9", "GHSA-1", "High"),
        ("7.0", "GHSA-1", "High"),
        ("6.9", "GHSA-1", "Medium"),
        ("4.0", "GHSA-1", "Medium"),
        ("3.9", "GHSA-1", "Low"),
        # Not every vulnerability has a score
        ("", "GHSA-1", "Medium"),
        # Malicious packages never have one
        ("", "MAL-1", "Critical"),
    ],
)
def test_severity_depends_on_the_score(scan, score, id, severity):
    [finding] = scan(make_package("a", "1.0", (score, {id: "Bad"})))

    assert finding.severity == severity


@pytest.mark.parametrize(
    ("score", "id", "estimated"),
    [("", "GHSA-1", True), ("5.0", "GHSA-1", False), ("", "MAL-1", False)],
)
def test_message_says_when_the_severity_is_an_estimate(scan, score, id, estimated):
    [finding] = scan(make_package("a", "1.0", (score, {id: "Bad"})))

    assert ("estimate" in finding.message) == estimated


@pytest.mark.parametrize(
    ("line", "count"),
    [
        ("Foo_Bar==1.0", 1),
        ("foo-bar == 1.0", 1),
        ("foo.bar[extra]==1.0 ; python_version > '3'", 1),
        # OSV-Scanner reports the lowest version, but a newer one may be installed
        ("foo-bar>=1.0", 0),
        ("foo-bar~=1.0", 0),
        ("other-foo-bar==1.0\nfoo-bar>=1.0", 0),
    ],
)
def test_requirements_need_an_exact_version(scan, line, count):
    package = make_package("foo-bar", "1.0", ("7.5", {"GHSA-1": "Bad"}))

    assert len(scan(package, file="requirements.txt", text=f"{line}\n")) == count


def test_scans_every_lockfile(calls, tmp_path):
    files = ["package-lock.json", "web/yarn.lock", "api/uv.lock", "requirements.txt"]
    for file in [*files, "main.py", "package.json"]:
        (tmp_path / file).parent.mkdir(exist_ok=True)
        (tmp_path / file).write_text("")

    run_osv_scanner(tmp_path)

    [(command, _)] = calls
    scanned = {part.removeprefix(":") for part in command if str(tmp_path) in part}
    assert scanned == {str(tmp_path / file) for file in files}


def test_does_not_run_without_lockfiles(calls, tmp_path):
    (tmp_path / "main.py").write_text("")

    assert run_osv_scanner(tmp_path) == []
    assert calls == []


def test_secrets_are_not_passed_on(calls, monkeypatch, tmp_path):
    monkeypatch.setenv("ENCRYPTION_KEY", "secret")
    (tmp_path / "uv.lock").write_text("")

    run_osv_scanner(tmp_path)

    [(_, env)] = calls
    assert list(env) == ["PATH"]


# 127 is a failed lookup or a broken lockfile
@pytest.mark.parametrize("code", [2, 127, 128])
def test_failure_is_an_error(monkeypatch, tmp_path, code):
    (tmp_path / "uv.lock").write_text("")
    monkeypatch.setattr(
        "osv_analyzer.subprocess.run",
        # It can print results even when it fails
        lambda command, **kwargs: subprocess.CompletedProcess(
            command, code, b'{"results": []}'
        ),
    )

    with pytest.raises(subprocess.CalledProcessError):
        run_osv_scanner(tmp_path)
