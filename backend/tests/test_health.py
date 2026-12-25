from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from database import get_db
from main import app

client = TestClient(app)


def test_health_ok():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"api": "ok", "database": "ok"}


def test_health_database_down():
    # Nothing listens on port 1, so the connection fails
    broken_engine = create_engine("postgresql+psycopg://localhost:1/preview")
    app.dependency_overrides[get_db] = lambda: Session(broken_engine)

    response = client.get("/health")
    app.dependency_overrides.clear()

    assert response.json() == {"api": "ok", "database": "error"}
