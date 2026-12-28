import pytest
from sqlalchemy import select

import worker
from analysis.matching import get_fingerprint, mark_introduced
from models import Finding


def fake_semgrep(code):
    """Report every call to bad(), from its first line to its closing bracket."""
    findings = []
    for path in sorted(code.rglob("*.py")):
        lines = path.read_text().split("\n")
        for start, line in enumerate(lines, 1):
            if "bad(" not in line:
                continue
            end = start
            while ")" not in lines[end - 1]:
                end += 1
            findings.append(
                Finding(
                    rule="no-bad",
                    severity="High",
                    category="Bug",
                    message="Do not call bad",
                    file=path.relative_to(code).as_posix(),
                    start_line=start,
                    end_line=end,
                    snippet="",
                )
            )
    return findings


@pytest.fixture
def analyze(db, monkeypatch, analysis):
    """Analyze a pull request and return which findings it introduced.

    The code before and after is given as the text of each file.
    """

    def analyze(before, after, changed_files):
        versions = {"base-sha": before, "head-sha": after}

        def download_code(access_token, repo, commit, files, folder):
            folder.mkdir()
            for name in files:
                (folder / name).write_text(versions[commit][name])
            return folder

        monkeypatch.setattr("worker.get_changed_files", lambda *args: changed_files)
        monkeypatch.setattr("worker.download_code", download_code)
        monkeypatch.setattr("worker.ANALYZERS", {"Semgrep": fake_semgrep})
        worker.run_analysis(analysis.id)

        findings = db.scalars(
            select(Finding).order_by(Finding.file, Finding.start_line)
        )
        return [
            (finding.file, finding.start_line, finding.introduced)
            for finding in findings
        ]

    return analyze


@pytest.fixture
def edit(analyze):
    """Analyze a change to main.py and return each finding's line and result."""

    def edit(before, after):
        findings = analyze(
            {"main.py": before}, {"main.py": after}, [("main.py", "main.py")]
        )
        return [(line, introduced) for file, line, introduced in findings]

    return edit


def test_unchanged_code_is_existing(edit):
    assert edit("bad(1)\n", "bad(1)\nprint()\n") == [(1, False)]


def test_moved_code_is_existing(edit):
    assert edit("bad(1)\n", "\n" * 10 + "bad(1)\n") == [(11, False)]


def test_reordered_code_is_existing(edit):
    assert edit("bad(1)\nbad(2)\n", "bad(2)\nbad(1)\n") == [(1, False), (2, False)]


def test_whitespace_is_ignored(edit):
    before = "bad(1,2)\n"
    after = "if True:\n    bad(\n        1, 2\n    )\n"

    assert edit(before, after) == [(2, False)]


def test_edited_code_is_introduced(edit):
    assert edit("bad(1)\n", "bad(2)\n") == [(1, True)]


def test_new_problem_is_introduced(edit):
    assert edit("bad(1)\n", "bad(1)\nbad(2)\n") == [(1, False), (2, True)]


def test_extra_copy_is_introduced(edit):
    findings = edit("bad(1)\nbad(1)\n", "bad(1)\nbad(1)\nbad(1)\n")

    assert sorted(introduced for line, introduced in findings) == [False, False, True]


def test_removed_copy(edit):
    assert edit("bad(1)\nbad(1)\n", "bad(1)\n") == [(1, False)]


def test_edit_near_the_end_of_long_code_is_introduced(edit):
    before = "bad(\n" + "1,\n" * 500 + "2)\n"
    after = "bad(\n" + "1,\n" * 500 + "3)\n"

    assert edit(before, after) == [(1, True)]


def test_renamed_file(analyze):
    findings = analyze(
        {"old.py": "bad(1)\n"},
        {"new.py": "bad(1)\nbad(2)\n"},
        [("old.py", "new.py")],
    )

    assert findings == [("new.py", 1, False), ("new.py", 2, True)]


def test_files_that_swap_names(analyze):
    findings = analyze(
        {"a.py": "bad(1)\n", "b.py": "bad(2)\n"},
        {"a.py": "bad(2)\n", "b.py": "bad(1)\n"},
        [("a.py", "b.py"), ("b.py", "a.py")],
    )

    assert findings == [("a.py", 1, False), ("b.py", 1, False)]


def test_new_file_in_place_of_a_renamed_one(analyze):
    findings = analyze(
        {"a.py": "bad(1)\n"},
        {"a.py": "bad(1)\n", "b.py": "bad(1)\n"},
        [("a.py", "b.py"), (None, "a.py")],
    )

    assert findings == [("a.py", 1, True), ("b.py", 1, False)]


def test_same_code_in_another_file_is_introduced(analyze):
    findings = analyze(
        {"main.py": "bad(1)\n", "deleted.py": "bad(1)\n"},
        {"main.py": "bad(1)\n", "added.py": "bad(1)\n"},
        [("main.py", "main.py"), ("deleted.py", None), (None, "added.py")],
    )

    assert findings == [("added.py", 1, True), ("main.py", 1, False)]


def test_another_rule_on_the_same_code_is_introduced(tmp_path):
    (tmp_path / "main.py").write_text("bad(1)\n")
    [before] = fake_semgrep(tmp_path)
    [same, other] = fake_semgrep(tmp_path) + fake_semgrep(tmp_path)
    other.rule = "another-rule"
    for finding in [before, same, other]:
        finding.fingerprint = get_fingerprint(finding, tmp_path, "main.py")

    mark_introduced([before], [same, other])

    assert (same.introduced, other.introduced) == (False, True)
