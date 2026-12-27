from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Usernames can change on GitHub, but this ID never does
    github_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    username: Mapped[str]
    name: Mapped[str | None]
    avatar_url: Mapped[str]
    # These three are empty when the user is logged out
    encrypted_access_token: Mapped[str | None]
    encrypted_refresh_token: Mapped[str | None]
    access_token_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )


class Analysis(Base):
    __tablename__ = "analyses"

    id: Mapped[int] = mapped_column(primary_key=True)
    # queued, running, completed or failed
    status: Mapped[str] = mapped_column(default="queued")
    # The worker uses this user's GitHub access
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    # The full name, such as octocat/hello
    repo: Mapped[str]
    pull_number: Mapped[int]
    # These two are empty until the worker looks them up
    head_commit: Mapped[str | None]
    merge_base: Mapped[str | None]
