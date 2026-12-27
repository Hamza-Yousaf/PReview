import re

HUNK_HEADER = re.compile(r"@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")


def parse_patch(patch: str) -> list[dict]:
    """Split a patch into lines with their old and new line numbers."""
    lines: list[dict] = []
    old = new = 0
    for line in patch.split("\n"):
        if header := HUNK_HEADER.match(line):
            # Says which line the next part of the file starts at
            old, new = int(header[1]), int(header[2])
            lines.append({"type": "header", "old": None, "new": None, "text": line})
        elif line.startswith("+"):
            lines.append({"type": "added", "old": None, "new": new, "text": line[1:]})
            new += 1
        elif line.startswith("-"):
            lines.append({"type": "deleted", "old": old, "new": None, "text": line[1:]})
            old += 1
        elif line.startswith("\\"):
            # "\ No newline at end of file" is a note, not a line of the file
            lines.append({"type": "note", "old": None, "new": None, "text": line[2:]})
        else:
            lines.append({"type": "unchanged", "old": old, "new": new, "text": line[1:]})
            old += 1
            new += 1
    return lines
