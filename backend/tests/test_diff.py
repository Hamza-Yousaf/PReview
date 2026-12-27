from diff import parse_patch


def rows(patch):
    return [
        (line["type"], line["old"], line["new"], line["text"])
        for line in parse_patch(patch)
    ]


def test_line_numbers():
    patch = "@@ -10,3 +10,4 @@ def hello():\n same\n-old\n+new\n+extra\n last"

    assert rows(patch) == [
        ("header", None, None, "@@ -10,3 +10,4 @@ def hello():"),
        ("unchanged", 10, 10, "same"),
        ("deleted", 11, None, "old"),
        ("added", None, 11, "new"),
        ("added", None, 12, "extra"),
        ("unchanged", 12, 13, "last"),
    ]


def test_each_header_restarts_the_numbers():
    patch = "@@ -1 +1 @@\n-a\n+b\n@@ -50,2 +50,2 @@\n c\n-d\n+e"

    assert rows(patch)[4:] == [
        ("unchanged", 50, 50, "c"),
        ("deleted", 51, None, "d"),
        ("added", None, 51, "e"),
    ]


def test_missing_newline_note_is_not_counted():
    patch = "@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b"

    assert rows(patch)[1:] == [
        ("deleted", 1, None, "a"),
        ("note", None, None, "No newline at end of file"),
        ("added", None, 1, "b"),
    ]


def test_code_that_looks_like_diff_syntax():
    patch = "@@ -1,2 +1,2 @@\n---count\n+++count\n @@ -9 +9 @@"

    assert rows(patch)[1:] == [
        ("deleted", 1, None, "--count"),
        ("added", None, 1, "++count"),
        ("unchanged", 2, 2, "@@ -9 +9 @@"),
    ]
