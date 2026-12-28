import pytest

from analysis.snippets import get_snippet


@pytest.fixture
def file(tmp_path):
    """A file with 30 numbered lines."""
    path = tmp_path / "main.js"
    path.write_text("".join(f"line {number}\n" for number in range(1, 31)))
    return path


@pytest.mark.parametrize(
    ("start", "end", "first", "last"),
    [
        # Three lines before and after
        (10, 11, 7, 14),
        # Near the start and end of the file
        (1, 1, 1, 4),
        (2, 2, 1, 5),
        (30, 30, 27, 30),
        # At most ten of the finding's own lines
        (10, 19, 7, 22),
        (10, 20, 7, 19),
        (10, 30, 7, 19),
    ],
)
def test_lines_around_the_finding(file, start, end, first, last):
    snippet, snippet_start = get_snippet(file, start, end)

    assert snippet_start == first
    assert snippet.split("\n") == [f"line {n}" for n in range(first, last + 1)]


def test_long_lines_are_cut(tmp_path):
    file = tmp_path / "main.js"
    file.write_text("x" * 5000 + "\nshort\n")

    snippet, _ = get_snippet(file, 2, 2)

    # The long line does not push the finding out
    assert snippet == "x" * 200 + "\nshort"


def test_snippet_without_null_characters(tmp_path):
    file = tmp_path / "main.js"
    file.write_text("a\0b")

    assert get_snippet(file, 1, 1) == ("ab", 1)
