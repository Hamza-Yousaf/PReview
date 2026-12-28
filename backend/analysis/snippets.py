from pathlib import Path

# How many lines to add before and after a finding
CONTEXT = 3
# How many of a finding's own lines to keep
MAX_LINES = 10


def get_snippet(file: Path, start: int, end: int) -> tuple[str, int]:
    """Return the code around a finding and the number of its first line.

    If the finding is long, only its first lines are included.
    """
    lines = file.read_text(encoding="utf-8", errors="replace").split("\n")
    # A file that ends with a line break has no real line after it
    if lines[-1] == "":
        lines.pop()
    first = max(start - CONTEXT, 1)
    if end - start < MAX_LINES:
        last = end + CONTEXT
    else:
        last = start + MAX_LINES - 1
    snippet = "\n".join(line[:200] for line in lines[first - 1 : last])
    # PostgreSQL can't store the null character
    return snippet.replace("\0", ""), first
