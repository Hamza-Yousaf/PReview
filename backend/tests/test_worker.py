import pytest

import worker
from models import Analysis


@pytest.fixture
def analysis_id(db, monkeypatch):
    # The job uses the test database instead of opening its own connection
    monkeypatch.setattr("worker.SessionLocal", lambda: db)
    analysis = Analysis()
    db.add(analysis)
    db.commit()
    assert analysis.status == "queued"
    return analysis.id


def test_analysis_completes(db, monkeypatch, analysis_id):
    statuses = []

    def analyze():
        statuses.append(db.get_one(Analysis, analysis_id).status)

    monkeypatch.setattr("worker.analyze", analyze)

    worker.run_analysis(analysis_id)

    assert statuses == ["running"]
    assert db.get_one(Analysis, analysis_id).status == "completed"


def test_analysis_fails(db, monkeypatch, analysis_id):
    def analyze():
        raise ValueError("Something broke")

    monkeypatch.setattr("worker.analyze", analyze)

    with pytest.raises(ValueError):
        worker.run_analysis(analysis_id)

    assert db.get_one(Analysis, analysis_id).status == "failed"
