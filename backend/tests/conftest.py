import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import Base, engine, get_db
from main import app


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
