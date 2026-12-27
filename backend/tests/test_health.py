import pytest
from fastapi.testclient import TestClient
from redis.exceptions import ConnectionError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from database import get_db
from main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def fake_services(monkeypatch):
    # The tests run without Redis or a worker
    monkeypatch.setattr("main.redis_client.ping", lambda: True)
    monkeypatch.setattr(
        "main.celery_app.control.ping", lambda: [{"celery@worker": {"ok": "pong"}}]
    )


def test_health_ok():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "api": "ok",
        "database": "ok",
        "redis": "ok",
        "worker": "ok",
    }


def test_health_database_down():
    # Nothing listens on port 1, so the connection fails
    broken_engine = create_engine("postgresql+psycopg://localhost:1/preview")
    app.dependency_overrides[get_db] = lambda: Session(broken_engine)

    response = client.get("/health")
    app.dependency_overrides.clear()

    assert response.json()["database"] == "error"


def test_health_redis_down(monkeypatch):
    def ping():
        raise ConnectionError

    monkeypatch.setattr("main.redis_client.ping", ping)

    response = client.get("/health")

    # The worker can only be reached through Redis
    assert response.json()["redis"] == "error"
    assert response.json()["worker"] == "error"


def test_health_worker_down(monkeypatch):
    monkeypatch.setattr("main.celery_app.control.ping", list)

    response = client.get("/health")

    assert response.json()["redis"] == "ok"
    assert response.json()["worker"] == "error"
