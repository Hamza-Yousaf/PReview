import json
import subprocess
from pathlib import Path

import pytest

from analysis import semgrep_analyzer
from analysis.semgrep_analyzer import run_semgrep

OUR_RULES = str(Path(semgrep_analyzer.__file__).parent.parent / "rules")


@pytest.fixture
def our_rules(monkeypatch):
    # The published rules only exist in the Docker image
    monkeypatch.setattr("analysis.semgrep_analyzer.RULES", [OUR_RULES])


def fake_output(monkeypatch, *matches):
    output = json.dumps({"results": matches}).encode()
    monkeypatch.setattr(
        "analysis.semgrep_analyzer.subprocess.run",
        lambda command, **kwargs: subprocess.CompletedProcess(command, 0, output),
    )


def make_match(severity, category):
    return {
        "check_id": "some-rule",
        "path": "main.py",
        "start": {"line": 1},
        "end": {"line": 1},
        "extra": {
            "message": "Something is wrong",
            "severity": severity,
            "metadata": {"category": category},
        },
    }


def test_finds_a_problem(our_rules, tmp_path):
    (tmp_path / "src").mkdir()
    (tmp_path / "src/main.py").write_text(
        "import httpx\n\nhttpx.get(\n    'https://example.com',\n    verify=False,\n)\n"
    )

    [finding] = run_semgrep(tmp_path)

    assert finding.rule.endswith("httpx-verify-disabled")
    assert finding.severity == "High"
    assert finding.category == "Security"
    assert finding.file == "src/main.py"
    assert (finding.start_line, finding.end_line) == (3, 6)
    assert finding.snippet.startswith("import httpx\n\nhttpx.get(")
    assert finding.snippet.endswith(")")
    assert finding.snippet_start == 1


def test_finds_nothing(our_rules, tmp_path):
    (tmp_path / "main.py").write_text("print('hi')\n")

    assert run_semgrep(tmp_path) == []


def test_semgrep_failure_is_an_error(monkeypatch, tmp_path):
    monkeypatch.setattr("analysis.semgrep_analyzer.RULES", ["/does-not-exist"])

    with pytest.raises(subprocess.CalledProcessError):
        run_semgrep(tmp_path)


def test_secrets_are_not_passed_on(monkeypatch, tmp_path):
    environments = []

    def run(command, env, **kwargs):
        environments.append(env)
        return subprocess.CompletedProcess(command, 0, b'{"results": []}')

    monkeypatch.setenv("ENCRYPTION_KEY", "secret")
    monkeypatch.setattr("analysis.semgrep_analyzer.subprocess.run", run)

    run_semgrep(tmp_path)

    assert list(environments[0]) == ["PATH"]


def test_converts_severity_and_category(monkeypatch, tmp_path):
    (tmp_path / "main.py").write_text("")
    fake_output(
        monkeypatch,
        make_match("ERROR", "security"),
        make_match("WARNING", "correctness"),
        make_match("INFO", "security"),
    )

    findings = run_semgrep(tmp_path)

    assert [(finding.severity, finding.category) for finding in findings] == [
        ("High", "Security"),
        ("Medium", "Bug"),
        ("Low", "Security"),
    ]
