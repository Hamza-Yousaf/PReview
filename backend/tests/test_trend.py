import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from main import app
from models import Analysis, Finding, User
from routes.auth import get_current_user

URL = "/repos/octocat/hello/trend"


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
    """Save an analysis with a finding for each severity given."""

    def add_analysis(
        pull_number,
        severities=(),
        status="completed",
        introduced=True,
        repo="octocat/hello",
        user_id=user.id,
    ):
        analysis = Analysis(
            status=status,
            user_id=user_id,
            repo=repo,
            pull_number=pull_number,
            head_commit="head-sha",
            merge_base="base-sha",
        )
        db.add(analysis)
        db.flush()
        for severity in severities:
            db.add(
                Finding(
                    analysis_id=analysis.id,
                    rule="a-rule",
                    severity=severity,
                    category="Security",
                    message="A problem",
                    file="main.py",
                    start_line=1,
                    end_line=1,
                    snippet="",
                    introduced=introduced,
                )
            )
        db.commit()
        return analysis

    return add_analysis


def get_totals(client):
    """Return the number of findings of each pull request, in order."""
    return [
        (pull["pull_number"], sum(pull["severities"].values()))
        for pull in client.get(URL).json()
    ]


def test_counts_by_severity(client, add_analysis):
    analysis = add_analysis(4, ["High", "Low", "High"])

    response = client.get(URL)

    assert response.status_code == 200
    [pull] = response.json()
    assert pull["pull_number"] == 4
    assert pull["analysis_id"] == analysis.id
    assert pull["created_at"] is not None
    # Lists also compare the order
    assert list(pull["severities"].items()) == [
        ("Critical", 0),
        ("High", 2),
        ("Medium", 0),
        ("Low", 1),
    ]


def test_leaves_out_existing_findings(client, db, add_analysis):
    analysis = add_analysis(1, ["High", "High"])
    db.query(Finding).filter_by(analysis_id=analysis.id).first().introduced = False
    db.commit()

    assert get_totals(client) == [(1, 1)]


def test_sorted_by_pull_number(client, add_analysis):
    add_analysis(1, ["High"])
    add_analysis(3, ["High", "Low"])
    # Analyzing a pull request again doesn't move it
    add_analysis(1, ["High"])

    assert get_totals(client) == [(1, 1), (3, 2)]


@pytest.mark.parametrize("status", ["queued", "running", "partial", "failed"])
def test_uses_the_latest_complete_analysis(client, add_analysis, status):
    add_analysis(1, ["High", "High", "High"])
    add_analysis(1, ["High", "High"])
    add_analysis(1, ["High"], status=status)

    assert get_totals(client) == [(1, 2)]


def test_leaves_out_pulls_without_a_complete_analysis(client, add_analysis):
    add_analysis(1, ["High"], status="partial")

    assert client.get(URL).json() == []


def test_includes_pulls_without_introduced_findings(client, add_analysis):
    add_analysis(1)
    add_analysis(2, ["High"], introduced=False)

    assert get_totals(client) == [(1, 0), (2, 0)]


# Counting zero would wrongly look like nothing was introduced
def test_leaves_out_analyses_from_before_matching(client, add_analysis):
    add_analysis(1, ["High"], introduced=None)

    assert client.get(URL).json() == []


def test_hides_other_repos_and_users(client, db, add_analysis):
    add_analysis(1, ["High"], repo="octocat/other")
    add_analysis(1, ["High"], user_id=add_user(db, 2).id)

    assert client.get(URL).json() == []


def test_uses_one_query(client, db, add_analysis):
    for number in range(3):
        add_analysis(number, ["High"])
    queries = []
    connection = db.connection()

    def count(conn, cursor, statement, *args):
        if "FROM analyses" in statement:
            queries.append(statement)

    event.listen(connection, "before_cursor_execute", count)
    pulls = client.get(URL).json()
    event.remove(connection, "before_cursor_execute", count)

    assert len(pulls) == 3
    assert len(queries) == 1


def test_login_is_required(db):
    assert TestClient(app).get(URL).status_code == 401
