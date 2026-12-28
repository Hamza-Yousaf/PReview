import pytest
from sqlalchemy import select

import worker
from analysis.lizard_analyzer import run_lizard
from models import Finding


def function(name, score, step=1):
    """Return a function with the given complexity.

    The step changes the code without changing the complexity.
    """
    # A function starts at 1, and each if adds 1
    lines = [f"def {name}(x):"]
    for number in range(score - 1):
        lines += [f"    if x == {number}:", f"        x += {step}"]
    lines.append("    return x")
    return "\n".join(lines) + "\n\n\n"


def callback(score):
    """Return a JavaScript function without a name."""
    lines = "".join(f"  if (x === {number}) x++\n" for number in range(score - 1))
    return f"items.map((x) => {{\n{lines}  return x\n}})\n"


@pytest.fixture
def analyze(db, monkeypatch, analysis):
    """Analyze a pull request, given the text of each file before and after."""

    def analyze(before, after, changed_files):
        versions = {"base-sha": before, "head-sha": after}

        def download_code(access_token, repo, commit, files, folder):
            folder.mkdir()
            for name in files:
                (folder / name).write_text(versions[commit][name])
            return folder

        monkeypatch.setattr("worker.get_changed_files", lambda *args: changed_files)
        monkeypatch.setattr("worker.download_code", download_code)
        monkeypatch.setattr("worker.ANALYZERS", {"Lizard": run_lizard})
        worker.run_analysis(analysis.id)
        return db.scalars(
            select(Finding).order_by(Finding.file, Finding.start_line)
        ).all()

    return analyze


@pytest.fixture
def edit(analyze):
    """Analyze a change to a single file."""

    def edit(before, after, file="main.py"):
        return analyze({file: before}, {file: after}, [(file, file)])

    return edit


def test_going_over_the_limit_is_introduced(edit):
    [finding] = edit(function("busy", 8), function("busy", 12))

    assert finding.introduced is True
    assert finding.severity == "Low"
    assert "busy" in finding.message
    assert "8 to 12" in finding.message


def test_getting_worse_is_introduced(edit):
    [finding] = edit(function("busy", 12), function("busy", 19))

    assert finding.introduced is True
    assert finding.severity == "Medium"
    assert "12 to 19" in finding.message


def test_getting_worse_within_a_severity_is_introduced(edit):
    [finding] = edit(function("busy", 12), function("busy", 13))

    assert finding.introduced is True
    assert "12 to 13" in finding.message


def test_edit_with_the_same_score_is_existing(edit):
    [finding] = edit(function("busy", 12), function("busy", 12, step=2))

    assert finding.introduced is False
    assert "12" in finding.message
    assert "12 to 12" not in finding.message


def test_improving_is_existing(edit):
    [finding] = edit(function("busy", 19), function("busy", 12))

    assert finding.introduced is False
    assert "19 to 12" in finding.message


def test_going_back_within_the_limit_is_not_a_finding(edit):
    assert edit(function("busy", 19), function("busy", 10)) == []


def test_unchanged_function_is_existing(edit):
    code = function("busy", 12)

    [finding] = edit(code, function("other", 3) + code)

    assert finding.introduced is False


def test_new_function_is_introduced(edit):
    [finding] = edit(function("other", 3), function("other", 3) + function("busy", 12))

    assert finding.introduced is True
    assert "12" in finding.message
    assert "None" not in finding.message
    assert " to 12" not in finding.message


def test_function_in_a_new_file_is_introduced(analyze):
    [finding] = analyze({}, {"new.py": function("busy", 12)}, [(None, "new.py")])

    assert finding.introduced is True


def test_functions_are_compared_by_name(edit):
    before = function("first", 12) + function("second", 19)
    after = function("second", 19, step=2) + function("first", 14)

    second, first = edit(before, after)

    assert second.introduced is False
    assert first.introduced is True
    assert "12 to 14" in first.message


def test_renamed_file(analyze):
    before = function("same", 12) + function("worse", 12)
    after = function("same", 12, step=2) + function("worse", 14)

    same, worse = analyze({"old.py": before}, {"new.py": after}, [("old.py", "new.py")])

    assert (same.file, same.introduced) == ("new.py", False)
    assert worse.introduced is True
    assert "12 to 14" in worse.message


def test_same_name_in_another_file_is_not_compared(analyze):
    [added, main] = analyze(
        {"main.py": function("busy", 12)},
        {"main.py": function("busy", 12), "added.py": function("busy", 12)},
        [("main.py", "main.py"), (None, "added.py")],
    )

    assert (added.file, added.introduced) == ("added.py", True)
    assert (main.file, main.introduced) == ("main.py", False)


def test_same_name_twice_in_a_file(edit):
    # For example, methods of different classes. Only the second one changes
    before = function("run", 12) + function("run", 14)
    after = function("run", 12) + function("run", 17)

    first, second = edit(before, after)

    assert first.introduced is False
    assert second.introduced is True
    assert "14 to 17" in second.message


def test_new_function_before_others_with_the_same_name(edit):
    before = callback(3) + callback(12)

    new, old = edit(before, callback(14) + before, file="main.js")

    assert new.introduced is True
    assert " to 14" not in new.message
    assert old.introduced is False
    assert " to 12" not in old.message


def test_extra_function_with_the_same_name_and_score(edit):
    findings = edit(callback(12), callback(12) + callback(12), file="main.js")

    assert sorted(finding.introduced for finding in findings) == [False, True]


def test_simple_function_with_the_same_name_that_grows(edit):
    before = callback(3) + callback(12)

    grown, old = edit(before, callback(13) + callback(12), file="main.js")

    assert grown.introduced is True
    assert "3 to 13" in grown.message
    assert old.introduced is False


def test_nested_functions_are_compared_separately(edit):
    def nested(inner_score):
        inner = function("inner", inner_score).rstrip().replace("\n", "\n    ")
        outer = function("outer", 12)
        return outer.replace("def outer(x):\n", f"def outer(x):\n    {inner}\n")

    outer, inner = edit(nested(12), nested(15))

    assert outer.introduced is False
    assert inner.introduced is True
    assert "12 to 15" in inner.message
