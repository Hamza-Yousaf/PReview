from datetime import datetime

from sqlalchemy import BigInteger, DateTime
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
    encrypted_access_token: Mapped[str]
    encrypted_refresh_token: Mapped[str]
    access_token_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
