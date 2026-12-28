from pathlib import Path

import lizard

from analysis.snippets import get_snippet
from models import Finding
from settings import COMPLEXITY_LIMITS


def run_lizard(code: Path) -> list[Finding]:
    """Measure every function in a folder and return the ones that are too complex."""
    findings = []
    for path, function in measure_functions(code):
        severity = get_severity(function.cyclomatic_complexity)
        if severity:
            findings.append(to_finding(function, severity, path, code))
    return findings


def measure_functions(code: Path):
    """Give every function in a folder, along with its file."""
    # Lizard's own search skips identical files and those in .gitignore
    for path in code.rglob("*"):
        # Lizard would read files it doesn't know as if they were C
        if not path.is_file() or not lizard.get_reader_for(str(path)):
            continue
        for function in lizard.analyze_file(str(path)).function_list:
            yield path, function


def get_severity(complexity: int) -> str | None:
    """Return how serious the complexity is, or None if it is within the limits."""
    for severity, limit in COMPLEXITY_LIMITS.items():
        if complexity > limit:
            return severity
    return None


def to_finding(function, severity: str, path: Path, code: Path) -> Finding:
    """Convert a function measured by Lizard to our own format."""
    start, end = function.start_line, function.end_line
    snippet, snippet_start = get_snippet(path, start, end)
    return Finding(
        rule="cyclomatic-complexity",
        severity=severity,
        category="Complexity",
        message=get_message(function.name, function.cyclomatic_complexity),
        file=path.relative_to(code).as_posix(),
        start_line=start,
        end_line=end,
        snippet=snippet,
        snippet_start=snippet_start,
        function=function.name,
        complexity=function.cyclomatic_complexity,
    )


def get_message(function: str, complexity: int, old: int | None = None) -> str:
    """Describe a complex function, with its old complexity if that was different."""
    if old is None or old == complexity:
        change = f"has a complexity of {complexity}"
    else:
        change = f"went from a complexity of {old} to {complexity}"
    return (
        f"{function} {change}, above the limit of {COMPLEXITY_LIMITS['Low']}. "
        "Splitting it into smaller functions would make it easier to test."
    )
