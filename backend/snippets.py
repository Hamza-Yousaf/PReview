from pathlib import Path


def get_snippet(file: Path, start: int, end: int) -> str:
    """Return the lines from start to end, cut short if there are many."""
    lines = file.read_text(encoding="utf-8", errors="replace").split("\n")
    snippet = "\n".join(lines[start - 1 : end][:10])
    # PostgreSQL can't store the null character
    return snippet[:1000].replace("\0", "")
