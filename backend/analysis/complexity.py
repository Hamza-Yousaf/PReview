from collections import defaultdict
from itertools import zip_longest
from pathlib import Path

from analysis.lizard_analyzer import get_message, measure_functions
from models import Finding

# The scores of the functions in each file, by file and function name.
# A name can have several, such as methods of different classes
Scores = dict[tuple[str, str], list[int]]


def get_scores(code: Path | None, renames: dict[str, str]) -> Scores:
    """Measure every function in a folder, including the simple ones.

    The renames give the new name of each file that is renamed later.
    """
    scores: Scores = defaultdict(list)
    if not code:
        return scores
    for path, function in measure_functions(code):
        file = path.relative_to(code).as_posix()
        key = (renames.get(file, file), function.name)
        scores[key].append(function.cyclomatic_complexity)
    return scores


def compare_complexity(before: Scores, after: Scores, findings: list[Finding]):
    """Mark which complex functions the pull request added or made worse."""
    old_scores = {
        key: match_scores(before.get(key, []), scores) for key, scores in after.items()
    }
    for finding in findings:
        # Only complexity findings have these
        if finding.function is None or finding.complexity is None:
            continue
        # Each old score is used once
        old = old_scores[finding.file, finding.function][finding.complexity].pop(0)
        finding.introduced = old is None or finding.complexity > old
        finding.message = get_message(finding.function, finding.complexity, old)


def match_scores(before: list[int], after: list[int]) -> dict[int, list[int | None]]:
    """Return the old scores for each new score of functions with the same name.

    The old score is None for a function that was added.
    """
    matches: dict[int, list[int | None]] = defaultdict(list)
    remaining = before.copy()
    changed = []
    # Functions with an unchanged score go first, so the others can't take their place
    for score in after:
        if score in remaining:
            remaining.remove(score)
            matches[score].append(score)
        else:
            changed.append(score)
    # The rest are matched in the order they appear in the file
    for score, old in zip_longest(changed, remaining[: len(changed)]):
        matches[score].append(old)
    return matches
