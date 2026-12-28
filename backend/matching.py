from collections import Counter
from hashlib import sha256
from pathlib import Path

from models import Finding


def get_fingerprint(finding: Finding, code: Path, file: str) -> str:
    """Return an ID that stays the same when the problem moves to another line.

    The file is the name to use in the ID, which can differ from the finding's.
    """
    if finding.category == "Dependency":
        # The problem is in the package, so the line doesn't matter
        content = f"{finding.package} {finding.version}"
    else:
        text = (code / finding.file).read_text(encoding="utf-8", errors="replace")
        # The snippet can be cut short, so the lines are read in full
        lines = text.split("\n")[finding.start_line - 1 : finding.end_line]
        # Splitting and joining removes all whitespace
        content = "".join("".join(lines).split())
    return sha256(f"{finding.rule}\n{file}\n{content}".encode()).hexdigest()


def mark_introduced(before: list[Finding], after: list[Finding]):
    """Mark which of the findings after the pull request were not there before."""
    remaining = Counter(finding.fingerprint for finding in before)
    for finding in after:
        finding.introduced = remaining[finding.fingerprint] == 0
        if not finding.introduced:
            # Each earlier finding is used once, so an extra copy is introduced
            remaining[finding.fingerprint] -= 1
