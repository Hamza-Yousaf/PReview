from snippets import get_snippet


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
