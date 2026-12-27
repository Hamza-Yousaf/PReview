import json
import subprocess
from pathlib import Path

import pytest

import semgrep_analyzer
from semgrep_analyzer import get_snippet, run_semgrep

OUR_RULES = str(Path(semgrep_analyzer.__file__).parent / "rules")


@pytest.fixture
def our_rules(monkeypatch):
    # The published rules only exist in the Docker image
    monkeypatch.setattr("semgrep_analyzer.RULES", [OUR_RULES])


def fake_output(monkeypatch, *matches):
    output = json.dumps({"results": matches}).encode()
    monkeypatch.setattr(
        "semgrep_analyzer.subprocess.run",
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
    assert finding.snippet.startswith("httpx.get(")
    assert finding.snippet.endswith(")")


def test_finds_nothing(our_rules, tmp_path):
    (tmp_path / "main.py").write_text("print('hi')\n")

    assert run_semgrep(tmp_path) == []


def test_semgrep_failure_is_an_error(monkeypatch, tmp_path):
    monkeypatch.setattr("semgrep_analyzer.RULES", ["/does-not-exist"])

    with pytest.raises(subprocess.CalledProcessError):
        run_semgrep(tmp_path)


def test_secrets_are_not_passed_on(monkeypatch, tmp_path):
    environments = []

    def run(command, env, **kwargs):
        environments.append(env)
        return subprocess.CompletedProcess(command, 0, b'{"results": []}')

    monkeypatch.setenv("ENCRYPTION_KEY", "secret")
    monkeypatch.setattr("semgrep_analyzer.subprocess.run", run)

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


def test_snippet_is_short(tmp_path):
    file = tmp_path / "main.js"
    file.write_text("first\n" + "line\n" * 50 + "x" * 5000)

    assert get_snippet(file, 1, 2) == "first\nline"
    assert len(get_snippet(file, 1, 40).split("\n")) == 10
    assert len(get_snippet(file, 52, 52)) == 1000


def test_snippet_without_null_characters(tmp_path):
    file = tmp_path / "main.js"
    file.write_text("a\0b")

    assert get_snippet(file, 1, 1) == "ab"
