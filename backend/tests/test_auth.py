from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from auth import get_access_token
from database import Base, engine, get_db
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
    # Tests use their own empty tables, and everything is rolled back at the end
    with engine.connect() as connection:
        connection.execute(text("CREATE SCHEMA test"))
        connection.execute(text("SET search_path TO test"))
        Base.metadata.create_all(connection)
        with Session(connection, join_transaction_mode="create_savepoint") as session:
            app.dependency_overrides[get_db] = lambda: session
            yield session
        app.dependency_overrides.clear()
        connection.rollback()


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


def log_in(client, db, monkeypatch):
    fake_github(monkeypatch, TOKENS)
    state = start_login(client)
    client.get("/auth/callback", params={"code": "abc", "state": state})
    return db.scalars(select(User)).one()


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
    user = log_in(client, db, monkeypatch)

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


def test_logout(client, db, monkeypatch):
    user = log_in(client, db, monkeypatch)
    old_cookie = client.cookies["session"]

    response = client.post("/auth/logout")

    assert response.status_code == 204
    assert "session" not in client.cookies
    assert user.encrypted_access_token is None
    assert user.encrypted_refresh_token is None
    # A copy of the old cookie no longer works either
    client.cookies.set("session", old_cookie)
    assert client.get("/auth/me").status_code == 401


def test_logout_needs_a_session(client):
    assert client.post("/auth/logout").status_code == 401


def test_valid_token_is_not_refreshed(client, db, monkeypatch):
    user = log_in(client, db, monkeypatch)
    fake_github(monkeypatch, {**TOKENS, "access_token": "new-access"})

    assert get_access_token(user, db) == "access-123"


def test_expired_token_is_refreshed(client, db, monkeypatch):
    user = log_in(client, db, monkeypatch)
    user.access_token_expires_at = datetime.now(UTC) - timedelta(hours=1)
    db.commit()
    fake_github(
        monkeypatch,
        {**TOKENS, "access_token": "new-access", "refresh_token": "new-refresh"},
    )

    assert get_access_token(user, db) == "new-access"
    assert decrypt(user.encrypted_refresh_token) == "new-refresh"
    assert user.access_token_expires_at > datetime.now(UTC) + timedelta(hours=7)


def test_refused_refresh_logs_the_user_out(client, db, monkeypatch):
    user = log_in(client, db, monkeypatch)
    user.access_token_expires_at = datetime.now(UTC) - timedelta(hours=1)
    db.commit()
    fake_github(monkeypatch, {"error": "bad_refresh_token"})

    with pytest.raises(HTTPException) as error:
        get_access_token(user, db)

    assert error.value.status_code == 401
    assert client.get("/auth/me").status_code == 401
