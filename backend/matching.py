from collections import Counter
from collections.abc import Callable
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


def compare_findings(
    before: list[Finding], after: list[Finding]
) -> tuple[list[Finding], list[Finding], list[Finding]]:
    """Return the resolved, remaining and added findings between two analyses."""
    resolved = before.copy()
    remaining: list[Finding] = []
    added = after
    # Exact matches go first, so the others can't take their place
    for is_match in [has_same_fingerprints, is_same_problem]:
        unmatched = []
        for finding in added:
            match = find_match(finding, resolved, is_match)
            if match:
                # Each earlier finding is used once, so an extra copy is added
                resolved.remove(match)
                remaining.append(finding)
            else:
                unmatched.append(finding)
        added = unmatched
    return resolved, remaining, added


def find_match(
    finding: Finding,
    others: list[Finding],
    is_match: Callable[[Finding, Finding], bool],
) -> Finding | None:
    for other in others:
        if is_match(other, finding):
            return other
    return None


def get_fingerprints(finding: Finding) -> set[str | None]:
    """Return the fingerprints of every rule that reported a finding."""
    return {finding.fingerprint, *finding.other_fingerprints}


def has_same_fingerprints(old: Finding, new: Finding) -> bool:
    return get_fingerprints(old) == get_fingerprints(new)


def is_same_problem(old: Finding, new: Finding) -> bool:
    if new.function is not None:
        # Any edit changes the fingerprint, but the function can still be too complex
        return (old.file, old.function) == (new.file, new.function)
    # One shared rule is enough
    return not get_fingerprints(old).isdisjoint(get_fingerprints(new))
