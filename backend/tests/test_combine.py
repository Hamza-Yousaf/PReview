import pytest
from sqlalchemy import select

import worker
from models import Finding


def found(rule, start, end, severity="Medium", category="Security", file="main.py"):
    return Finding(
        rule=rule,
        severity=severity,
        category=category,
        message=f"Message of {rule}",
        file=file,
        start_line=start,
        end_line=end,
        snippet=f"Lines {start} to {end}",
        snippet_start=start - 3,
    )


@pytest.fixture
def analyze(db, monkeypatch, analysis):
    """Save an analysis where the analyzers find the given problems before and after."""

    def analyze(before, after):
        def download_code(access_token, repo, commit, files, folder):
            folder.mkdir()
            for name in files:
                text = "\n".join(f"line {number}" for number in range(1, 51))
                (folder / name).write_text(text)
            return folder

        files = [("main.py", "main.py"), ("other.py", "other.py")]
        monkeypatch.setattr("worker.get_changed_files", lambda *args: files)
        monkeypatch.setattr("worker.download_code", download_code)
        monkeypatch.setattr(
            "worker.ANALYZERS",
            {"Semgrep": lambda code: before if code.name == "before" else after},
        )
        worker.run_analysis(analysis.id)
        return db.scalars(
            select(Finding).order_by(Finding.file, Finding.start_line, Finding.id)
        ).all()

    return analyze


def test_combines_rules_on_the_same_line(analyze):
    [finding] = analyze([], [found("a", 5, 5), found("b", 5, 5)])

    assert (finding.start_line, finding.end_line) == (5, 5)
    assert finding.introduced is True


def test_uses_the_most_severe_rule(analyze):
    [finding] = analyze(
        [],
        [
            found("low", 5, 5, "Low"),
            found("critical", 5, 5, "Critical"),
            found("high", 5, 5, "High"),
        ],
    )

    assert finding.severity == "Critical"
    assert finding.rule == "critical"
    assert finding.message == "Message of critical"
    assert sorted(finding.other_messages) == ["Message of high", "Message of low"]


def test_covers_all_the_lines(analyze):
    # The most severe rule only reports the last line
    [finding] = analyze([], [found("a", 19, 19, "High"), found("b", 17, 19)])

    assert (finding.start_line, finding.end_line) == (17, 19)
    # The snippet includes the finding's first line
    assert finding.snippet == "Lines 17 to 19"
    assert finding.snippet_start == 14


def test_lines_that_partly_overlap(analyze):
    [finding] = analyze([], [found("b", 7, 10), found("a", 5, 7)])

    assert (finding.start_line, finding.end_line) == (5, 10)


def test_lines_inside_an_earlier_longer_one(analyze):
    # The third overlaps the first, but not the second
    [finding] = analyze([], [found("a", 1, 20), found("b", 2, 3), found("c", 10, 11)])

    assert (finding.start_line, finding.end_line) == (1, 20)
    assert len(finding.other_messages) == 2


def test_lines_next_to_each_other_stay_separate(analyze):
    assert len(analyze([], [found("a", 5, 6), found("b", 7, 8)])) == 2


def test_other_categories_stay_separate(analyze):
    findings = [found("a", 5, 5), found("b", 5, 5, category="Bug")]

    assert len(analyze([], findings)) == 2


def test_nested_functions_stay_separate(analyze):
    outer = found("complexity", 1, 40, category="Complexity")
    inner = found("complexity", 5, 30, category="Complexity")
    inner.message = "Message of inner"

    findings = analyze([], [outer, inner])

    assert [(finding.start_line, finding.end_line) for finding in findings] == [
        (1, 40),
        (5, 30),
    ]
    assert [finding.other_messages for finding in findings] == [[], []]


def test_other_files_stay_separate(analyze):
    assert len(analyze([], [found("a", 5, 5), found("b", 5, 5, file="other.py")])) == 2


def test_introduced_and_existing_stay_separate(analyze):
    findings = analyze([found("a", 5, 5)], [found("a", 5, 5), found("b", 5, 5, "High")])

    assert {(finding.rule, finding.introduced) for finding in findings} == {
        ("a", False),
        ("b", True),
    }
    assert [finding.other_messages for finding in findings] == [[], []]


def test_same_message_is_kept_once(analyze):
    first, second = found("a", 5, 5), found("b", 5, 5)
    second.message = "Message of a"

    [finding] = analyze([], [first, second])

    assert finding.message == "Message of a"
    assert finding.other_messages == []


def test_keeps_the_fingerprints_of_every_rule(analyze):
    [combined, single] = analyze(
        [], [found("a", 5, 5), found("b", 5, 5, "High"), found("c", 9, 9)]
    )

    assert combined.rule == "b"
    assert len(combined.other_fingerprints) == 1
    assert combined.fingerprint not in combined.other_fingerprints
    assert single.other_fingerprints == []
