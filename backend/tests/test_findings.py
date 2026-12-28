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


def add_analysis(db, user, pull_number=1):
    analysis = Analysis(
        status="completed",
        user_id=user.id,
        repo="octocat/hello",
        pull_number=pull_number,
        head_commit="head-sha",
        merge_base="base-sha",
    )
    db.add(analysis)
    db.commit()
    return analysis


def add_finding(
    db,
    analysis,
    severity="High",
    file="main.py",
    line=1,
    introduced=True,
    category="Security",
):
    finding = Finding(
        analysis_id=analysis.id,
        rule="sql-injection",
        severity=severity,
        category=category,
        message="User input in a query",
        file=file,
        start_line=line,
        end_line=line + 1,
        snippet="query = name\ndb.execute(query)",
        snippet_start=line - 1,
        introduced=introduced,
        other_messages=["Unsafe SQL"],
    )
    db.add(finding)
    db.commit()
    return finding


@pytest.fixture
def user(db):
    return add_user(db, 1)


@pytest.fixture
def client(user):
    # The db fixture clears this at the end
    app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app)


def test_returns_findings(client, db, user):
    analysis = add_analysis(db, user)
    finding = add_finding(db, analysis, line=3)

    response = client.get(f"/analyses/{analysis.id}/findings")

    assert response.status_code == 200
    assert response.json() == {
        "findings": [
            {
                "id": finding.id,
                "severity": "High",
                "category": "Security",
                "message": "User input in a query",
                "file": "main.py",
                "start_line": 3,
                "end_line": 4,
                "introduced": True,
                "other_messages": ["Unsafe SQL"],
                "package": None,
                "version": None,
                "fixed_version": None,
                "advisory_url": None,
                "advisory_details": None,
                "snippet": "query = name\ndb.execute(query)",
                "snippet_start": 2,
            }
        ],
        "files": ["main.py"],
    }


def test_returns_the_package(client, db, user):
    analysis = add_analysis(db, user)
    details = {
        "package": "lodash",
        "version": "4.17.11",
        "fixed_version": "4.17.12",
        "advisory_url": "https://osv.dev/GHSA-1",
        "advisory_details": "Merging can **change** other objects.",
    }
    finding = add_finding(db, analysis)
    for name, value in details.items():
        setattr(finding, name, value)
    db.commit()

    [result] = client.get(f"/analyses/{analysis.id}/findings").json()["findings"]

    assert {name: result[name] for name in details} == details


# Findings saved before matching was added belong to neither group
@pytest.mark.parametrize("introduced", [True, False, None])
def test_returns_the_group(client, db, user, introduced):
    analysis = add_analysis(db, user)
    add_finding(db, analysis, introduced=introduced)

    [finding] = client.get(f"/analyses/{analysis.id}/findings").json()["findings"]

    assert finding["introduced"] is introduced


def test_most_serious_first(client, db, user):
    analysis = add_analysis(db, user)
    for severity in ["Medium", "Low", "Critical", "High"]:
        add_finding(db, analysis, severity)

    findings = client.get(f"/analyses/{analysis.id}/findings").json()["findings"]

    assert [finding["severity"] for finding in findings] == [
        "Critical",
        "High",
        "Medium",
        "Low",
    ]


def test_same_severity_is_sorted_by_place(client, db, user):
    analysis = add_analysis(db, user)
    add_finding(db, analysis, file="b.py", line=1)
    add_finding(db, analysis, file="a.py", line=10)
    add_finding(db, analysis, file="a.py", line=9)

    findings = client.get(f"/analyses/{analysis.id}/findings").json()["findings"]

    assert [(finding["file"], finding["start_line"]) for finding in findings] == [
        ("a.py", 9),
        ("a.py", 10),
        ("b.py", 1),
    ]


def test_only_findings_of_this_analysis(client, db, user):
    add_finding(db, add_analysis(db, user))
    clean = add_analysis(db, user, pull_number=2)

    response = client.get(f"/analyses/{clean.id}/findings")

    assert response.status_code == 200
    assert response.json() == {"findings": [], "files": []}


@pytest.mark.parametrize(
    ("filters", "expected"),
    [
        ({}, [1, 2, 3, 4]),
        ({"severity": "High"}, [1, 2]),
        ({"category": "Bug"}, [2, 3]),
        ({"file": "web/a b&c.ts"}, [2, 4]),
        ({"introduced": "true"}, [1, 3]),
        ({"introduced": "false"}, [2, 4]),
        # A finding has to match every filter
        ({"severity": "High", "category": "Bug"}, [2]),
        ({"severity": "High", "category": "Bug", "introduced": "true"}, []),
        ({"severity": "Unknown"}, []),
    ],
)
def test_filters_findings(client, db, user, filters, expected):
    analysis = add_analysis(db, user)
    other_file = "web/a b&c.ts"
    add_finding(db, analysis, "High", line=1)
    add_finding(
        db, analysis, "High", other_file, line=2, introduced=False, category="Bug"
    )
    add_finding(db, analysis, "Medium", line=3, category="Bug")
    add_finding(db, analysis, "Low", other_file, line=4, introduced=False)

    response = client.get(f"/analyses/{analysis.id}/findings", params=filters)

    assert response.status_code == 200
    data = response.json()
    assert [finding["start_line"] for finding in data["findings"]] == expected
    # Every file can still be picked
    assert data["files"] == ["main.py", other_file]


def test_filters_only_search_this_analysis(client, db, user):
    add_finding(db, add_analysis(db, user))
    other = add_analysis(db, user, pull_number=2)

    response = client.get(f"/analyses/{other.id}/findings?severity=High")

    assert response.json() == {"findings": [], "files": []}


def test_introduced_filter_must_be_true_or_false(client, db, user):
    analysis = add_analysis(db, user)

    response = client.get(f"/analyses/{analysis.id}/findings?introduced=maybe")

    assert response.status_code == 422


def test_other_users_cannot_see_findings(client, db):
    analysis = add_analysis(db, add_user(db, 2))
    add_finding(db, analysis)

    assert client.get(f"/analyses/{analysis.id}/findings").status_code == 404


def test_missing_analysis(client):
    assert client.get("/analyses/999999/findings").status_code == 404


def test_login_is_required(db):
    assert TestClient(app).get("/analyses/1/findings").status_code == 401


def test_summary_counts_introduced_findings(client, db, user):
    analysis = add_analysis(db, user)
    add_finding(db, analysis, "Medium", category="Dependency")
    add_finding(db, analysis, "High", category="Bug")
    add_finding(db, analysis, "High", category="Security")
    add_finding(db, analysis, "Critical", category="Security", introduced=False)

    response = client.get(f"/analyses/{analysis.id}/summary")

    assert response.status_code == 200
    summary = response.json()
    # Lists also compare the order
    assert list(summary["severities"].items()) == [("High", 2), ("Medium", 1)]
    assert list(summary["categories"].items()) == [
        ("Security", 1),
        ("Bug", 1),
        ("Dependency", 1),
    ]


def test_summary_without_introduced_findings(client, db, user):
    analysis = add_analysis(db, user)
    add_finding(db, analysis, introduced=False)

    response = client.get(f"/analyses/{analysis.id}/summary")

    assert response.json() == {"severities": {}, "categories": {}}


def test_summary_only_counts_this_analysis(client, db, user):
    add_finding(db, add_analysis(db, user))
    clean = add_analysis(db, user, pull_number=2)

    response = client.get(f"/analyses/{clean.id}/summary")

    assert response.json() == {"severities": {}, "categories": {}}


# Counting zero would wrongly look like nothing was introduced
def test_no_summary_from_before_matching(client, db, user):
    analysis = add_analysis(db, user)
    add_finding(db, analysis, introduced=None)

    response = client.get(f"/analyses/{analysis.id}/summary")

    assert response.status_code == 200
    assert response.json() is None


def test_other_users_cannot_see_the_summary(client, db):
    analysis = add_analysis(db, add_user(db, 2))

    assert client.get(f"/analyses/{analysis.id}/summary").status_code == 404


def test_summary_of_a_missing_analysis(client):
    assert client.get("/analyses/999999/summary").status_code == 404


def test_summary_requires_login(db):
    assert TestClient(app).get("/analyses/1/summary").status_code == 401
