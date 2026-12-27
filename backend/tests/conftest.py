from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import Base, engine, get_db
from encryption import encrypt
from main import app
from models import Analysis, User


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
def analysis(db, monkeypatch):
    # The job uses the test database instead of opening its own connection
    monkeypatch.setattr("worker.SessionLocal", lambda: db)
    user = User(
        github_id=1,
        username="octocat",
        avatar_url="https://example.com/octocat.png",
        encrypted_access_token=encrypt("access-123"),
        encrypted_refresh_token=encrypt("refresh-123"),
        access_token_expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    db.add(user)
    db.flush()
    analysis = Analysis(
        user_id=user.id,
        repo="octocat/hello",
        pull_number=1,
        head_commit="head-sha",
        merge_base="base-sha",
    )
    db.add(analysis)
    db.commit()
    monkeypatch.setattr(
        "worker.get_changed_files",
        lambda *args: [
            ("main.py", "main.py"),
            (None, "added.py"),
            ("deleted.py", None),
            ("old_name.py", "new_name.py"),
        ],
    )
    assert analysis.status == "queued"
    return analysis
