import pytest
from fastapi.testclient import TestClient

from main import app
from models import Analysis, Finding, User
from routes.auth import get_current_user


def add_user(db, github_id):
    user = User(github_id=github_id, username="octocat", avatar_url="")
    db.add(user)
    db.commit()
    return user


@pytest.fixture
def user(db):
    return add_user(db, 1)


@pytest.fixture
def client(user):
    # The db fixture clears this at the end
    app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app)


@pytest.fixture
def add_analysis(db, user):
    """Save an analysis with the given findings."""

    def add_analysis(*findings, status="completed", **details):
        values = {
            "user_id": user.id,
            "repo": "octocat/hello",
            "pull_number": 1,
            "head_commit": "head-sha",
            "merge_base": "base-sha",
        }
        analysis = Analysis(status=status, **{**values, **details})
        db.add(analysis)
        db.flush()
        for finding in findings:
            finding.analysis_id = analysis.id
            db.add(finding)
        db.commit()
        return analysis

    return add_analysis


def found(name, *fingerprints, severity="High", introduced=True, **details):
    """Return a finding with the name as its message."""
    first, *others = fingerprints or [name]
    values = {"rule": "a-rule", "category": "Security", "file": "main.py"}
    return Finding(
        severity=severity,
        message=name,
        start_line=1,
        end_line=1,
        snippet="",
        introduced=introduced,
        fingerprint=first,
        other_fingerprints=others,
        **{**values, **details},
    )


def complex_function(name, fingerprint, function="busy", file="main.py"):
    return found(name, fingerprint, category="Complexity", function=function, file=file)


def compare(client, analysis):
    """Return the names of the resolved, remaining and added findings."""
    response = client.get(f"/analyses/{analysis.id}/comparison")
    assert response.status_code == 200
    data = response.json()
    return tuple(
        [finding["message"] for finding in data[group]]
        for group in ["resolved", "remaining", "added"]
    )


def test_groups_findings(client, add_analysis):
    previous = add_analysis(found("fixed"), found("kept"), head_commit="old-sha")
    # Added is about the last analysis, even if the problem is older than the PR
    current = add_analysis(found("kept"), found("new", introduced=False))

    assert compare(client, current) == (["fixed"], ["kept"], ["new"])
    data = client.get(f"/analyses/{current.id}/comparison").json()
    assert data["previous_id"] == previous.id
    assert data["previous_commit"] == "old-sha"
    assert data["partial"] is False
    assert data["added"][0]["introduced"] is False


def test_remaining_findings_come_from_the_current_analysis(client, add_analysis):
    add_analysis(found("before", "same"))
    current = add_analysis(found("after", "same"))

    assert compare(client, current) == ([], ["after"], [])


def test_everything_resolved(client, add_analysis):
    add_analysis(found("fixed"))

    assert compare(client, add_analysis()) == (["fixed"], [], [])


def test_copies_are_counted(client, add_analysis):
    first = add_analysis(found("a", "same"))
    second = add_analysis(found("a", "same"), found("b", "same"))
    third = add_analysis(found("a", "same"))
    assert first.id < second.id

    resolved, remaining, added = compare(client, second)
    assert (len(resolved), len(remaining), len(added)) == (0, 1, 1)
    resolved, remaining, added = compare(client, third)
    assert (len(resolved), len(remaining), len(added)) == (1, 1, 0)


@pytest.mark.parametrize(
    ("before", "after"),
    [
        # The most serious rule stopped matching
        (["x", "y"], ["y"]),
        # A more serious rule started matching
        (["y"], ["x", "y"]),
        (["x", "y"], ["z", "y"]),
    ],
)
def test_any_shared_rule_matches(client, add_analysis, before, after):
    add_analysis(found("before", *before))
    current = add_analysis(found("after", *after))

    assert compare(client, current) == ([], ["after"], [])


def test_the_same_rules_match_first(client, add_analysis):
    add_analysis(found("both", "x", "y"), found("only x", "x"))
    current = add_analysis(found("only x", "x"), found("only y", "y"))

    assert compare(client, current) == ([], ["only x", "only y"], [])


def test_edited_complex_function_remains(client, add_analysis):
    add_analysis(complex_function("before", "old code"))
    current = add_analysis(complex_function("after", "new code"))

    assert compare(client, current) == ([], ["after"], [])


def test_other_complex_functions_do_not_match(client, add_analysis):
    add_analysis(complex_function("before", "a"))
    current = add_analysis(
        complex_function("other name", "b", function="other"),
        complex_function("other file", "c", file="other.py"),
    )

    resolved, remaining, added = compare(client, current)
    assert (resolved, remaining) == (["before"], [])
    assert sorted(added) == ["other file", "other name"]


def test_unchanged_function_matches_before_an_edited_one(client, add_analysis):
    # For example, methods of different classes
    add_analysis(complex_function("same", "a"))
    current = add_analysis(complex_function("new", "b"), complex_function("same", "a"))

    assert compare(client, current) == ([], ["same"], ["new"])


def test_most_serious_first(client, add_analysis):
    add_analysis()
    current = add_analysis(found("low", severity="Low"), found("high"))

    assert compare(client, current) == ([], [], ["high", "low"])


@pytest.mark.parametrize(
    ("before", "after", "partial"),
    [
        ("completed", "completed", False),
        ("partial", "completed", True),
        ("completed", "partial", True),
        ("partial", "partial", True),
    ],
)
def test_says_when_either_is_partial(client, add_analysis, before, after, partial):
    add_analysis(status=before)
    current = add_analysis(status=after)

    data = client.get(f"/analyses/{current.id}/comparison").json()

    assert data["partial"] is partial


def test_uses_the_analysis_just_before(client, add_analysis):
    add_analysis(found("first"))
    second = add_analysis(found("second"))
    third = add_analysis(found("third"))

    assert compare(client, third) == (["second"], [], ["third"])
    # Later analyses don't change an older comparison
    assert compare(client, second) == (["first"], [], ["second"])


def test_skips_failed_analyses(client, add_analysis):
    add_analysis(found("kept"))
    add_analysis(status="failed")
    current = add_analysis(found("kept"))

    assert compare(client, current) == ([], ["kept"], [])


def test_nothing_to_compare_with(client, db, add_analysis):
    add_analysis(found("a"), pull_number=2)
    add_analysis(found("a"), repo="octocat/other")
    add_analysis(found("a"), user_id=add_user(db, 2).id)
    current = add_analysis(found("a"))

    response = client.get(f"/analyses/{current.id}/comparison")

    assert response.status_code == 200
    assert response.json() is None


@pytest.mark.parametrize("status", ["queued", "running", "failed"])
def test_no_comparison_without_results(client, add_analysis, status):
    add_analysis(found("a"))
    current = add_analysis(status=status)

    assert client.get(f"/analyses/{current.id}/comparison").json() is None


# Without fingerprints, every finding would wrongly look resolved or added
def test_no_comparison_from_before_matching(client, add_analysis):
    old = found("a")
    old.fingerprint = None
    add_analysis(old)
    current = add_analysis(found("a"))

    assert client.get(f"/analyses/{current.id}/comparison").json() is None


def test_other_users_cannot_see_the_comparison(client, db, add_analysis):
    analysis = add_analysis(user_id=add_user(db, 2).id)

    assert client.get(f"/analyses/{analysis.id}/comparison").status_code == 404


def test_login_is_required(db):
    assert TestClient(app).get("/analyses/1/comparison").status_code == 401
