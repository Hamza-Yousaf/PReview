import json
import os
import subprocess
from pathlib import Path

from analysis.snippets import get_snippet
from models import Finding

RULES = [
    # Published rules, downloaded and combined in the Dockerfile
    "/semgrep-rules.json",
    # Our own rules
    str(Path(__file__).parent.parent / "rules"),
]

SEVERITIES = {
    "CRITICAL": "Critical",
    "ERROR": "High",
    "HIGH": "High",
    "WARNING": "Medium",
    "MEDIUM": "Medium",
    "INFO": "Low",
    "LOW": "Low",
}

CATEGORIES = {"security": "Security", "correctness": "Bug"}


def run_semgrep(code: Path) -> list[Finding]:
    """Run Semgrep on a folder and return what it found."""
    command = ["semgrep", "scan", "--json", "--quiet"]
    # Keeps Semgrep from contacting its own servers
    command += ["--metrics=off", "--disable-version-check"]
    for rules in RULES:
        command += ["--config", rules]
    result = subprocess.run(
        [*command, "."],
        cwd=code,
        # Replaces the worker's environment, which holds the app's secrets
        env={"PATH": os.environ["PATH"]},
        stdout=subprocess.PIPE,
        check=True,
    )
    return [to_finding(match, code) for match in json.loads(result.stdout)["results"]]


def to_finding(match: dict, code: Path) -> Finding:
    """Convert a Semgrep result to our own format."""
    start, end = match["start"]["line"], match["end"]["line"]
    snippet, snippet_start = get_snippet(code / match["path"], start, end)
    return Finding(
        rule=match["check_id"],
        severity=SEVERITIES[match["extra"]["severity"]],
        category=CATEGORIES[match["extra"]["metadata"]["category"]],
        message=match["extra"]["message"],
        file=match["path"],
        start_line=start,
        end_line=end,
        snippet=snippet,
        snippet_start=snippet_start,
    )
