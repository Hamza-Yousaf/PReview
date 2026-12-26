from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from database import Base, get_db
from encryption import decrypt
from main import app
from models import User

TOKENS = {
    "access_token": "access-123",
    "refresh_token": "refresh-123",
    "expires_in": 28800,
}
PROFILE = {
    "id": 1,
    "login": "octocat",
    "name": "Octo Cat",
    "avatar_url": "https://example.com/octocat.png",
}


@pytest.fixture
def db():
    # A temporary database, so tests never touch real users
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        app.dependency_overrides[get_db] = lambda: session
        yield session
    app.dependency_overrides.clear()


@pytest.fixture
def client(db):
    return TestClient(app, follow_redirects=False)


def fake_github(monkeypatch, tokens):
    def post(url, **kwargs):
        return httpx.Response(200, json=tokens, request=httpx.Request("POST", url))

    def get(url, **kwargs):
        return httpx.Response(200, json=PROFILE, request=httpx.Request("GET", url))

    monkeypatch.setattr("auth.httpx.post", post)
    monkeypatch.setattr("auth.httpx.get", get)


def start_login(client):
    response = client.get("/auth/login")
    url = urlparse(response.headers["location"])
    assert url.netloc == "github.com"
    return parse_qs(url.query)["state"][0]


def test_login(client, db, monkeypatch):
    fake_github(monkeypatch, TOKENS)
    state = start_login(client)

    response = client.get("/auth/callback", params={"code": "abc", "state": state})

    assert response.headers["location"] == "http://localhost:5173"
    assert client.get("/auth/me").json() == {
        "username": "octocat",
        "name": "Octo Cat",
        "avatar_url": "https://example.com/octocat.png",
    }


def test_tokens_are_encrypted(client, db, monkeypatch):
    fake_github(monkeypatch, TOKENS)
    state = start_login(client)
    client.get("/auth/callback", params={"code": "abc", "state": state})

    user = db.scalars(select(User)).one()

    assert "access-123" not in user.encrypted_access_token
    assert "refresh-123" not in user.encrypted_refresh_token
    assert decrypt(user.encrypted_access_token) == "access-123"
    assert decrypt(user.encrypted_refresh_token) == "refresh-123"


def test_logging_in_again_updates_the_user(client, db, monkeypatch):
    for access_token in ["first", "second"]:
        fake_github(monkeypatch, {**TOKENS, "access_token": access_token})
        state = start_login(client)
        client.get("/auth/callback", params={"code": "abc", "state": state})

    user = db.scalars(select(User)).one()

    assert decrypt(user.encrypted_access_token) == "second"


def test_wrong_state(client):
    start_login(client)

    response = client.get("/auth/callback", params={"code": "abc", "state": "wrong"})

    assert response.status_code == 400
    assert client.get("/auth/me").status_code == 401


def test_callback_without_login(client):
    response = client.get("/auth/callback", params={"code": "abc"})

    assert response.status_code == 400


def test_cancelled_login(client):
    state = start_login(client)

    response = client.get(
        "/auth/callback", params={"error": "access_denied", "state": state}
    )

    assert response.headers["location"] == "http://localhost:5173"
    assert client.get("/auth/me").status_code == 401


def test_github_rejects_the_code(client, monkeypatch):
    fake_github(monkeypatch, {"error": "bad_verification_code"})
    state = start_login(client)

    response = client.get("/auth/callback", params={"code": "abc", "state": state})

    assert response.status_code == 502
    assert client.get("/auth/me").status_code == 401
