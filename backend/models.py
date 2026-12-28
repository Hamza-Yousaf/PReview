from datetime import UTC, datetime

from sqlalchemy import ARRAY, BigInteger, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from database import Base

# Most serious first
SEVERITIES = ["Critical", "High", "Medium", "Low"]
CATEGORIES = ["Security", "Bug", "Complexity", "Dependency"]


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
    # Only one analysis per pull request can be queued or running
    __table_args__ = (
        Index(
            "one_active_analysis_per_pull",
            "repo",
            "pull_number",
            unique=True,
            postgresql_where=text("status IN ('queued', 'running')"),
        ),
        # Finds a pull request's analyses without reading the whole table
        Index("analyses_by_pull", "user_id", "repo", "pull_number"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # queued, running, completed, partial or failed.
    # Partial means some of the analyzers failed, and failed means all of them did
    # or the analysis could not run
    status: Mapped[str] = mapped_column(default="queued")
    # Empty for analyses saved before this was added
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
    # The worker uses this user's GitHub access
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    # The full name, such as octocat/hello
    repo: Mapped[str]
    pull_number: Mapped[int]
    head_commit: Mapped[str]
    # Where the pull request's branch split from the target branch
    merge_base: Mapped[str]
    # The default fills in analyses saved before this was added
    failed_analyzers: Mapped[list[str]] = mapped_column(
        ARRAY(String), server_default="{}"
    )
    # Why the analysis could not run, written for the user. Empty if it could,
    # and for analyses saved before this was added
    error: Mapped[str | None]


class Finding(Base):
    __tablename__ = "findings"

    id: Mapped[int] = mapped_column(primary_key=True)
    # The index finds an analysis's findings without reading the whole table
    analysis_id: Mapped[int] = mapped_column(ForeignKey("analyses.id"), index=True)
    # The name of the rule that matched
    rule: Mapped[str]
    # Critical, High, Medium or Low
    severity: Mapped[str]
    # Security, Bug, Complexity or Dependency
    category: Mapped[str]
    message: Mapped[str]
    # From less serious rules that reported the same problem.
    # The default fills in findings saved before this was added
    other_messages: Mapped[list[str]] = mapped_column(
        ARRAY(String), server_default="{}"
    )
    file: Mapped[str]
    start_line: Mapped[int]
    end_line: Mapped[int]
    # The code on those lines and a few around them.
    # If there are many, it ends before the last one
    snippet: Mapped[str]
    # The line the snippet starts at. Empty without a snippet, and for findings
    # saved before this was added, whose snippets start at start_line
    snippet_start: Mapped[int | None]
    # These two are empty for findings saved before matching was added.
    # The same problem has the same fingerprint in every version of the code
    fingerprint: Mapped[str | None]
    # Whether the pull request caused it
    introduced: Mapped[bool | None]
    # From less serious rules that reported the same problem.
    # The default fills in findings saved before this was added
    other_fingerprints: Mapped[list[str]] = mapped_column(
        ARRAY(String), server_default="{}"
    )
    # Only complexity findings have these two
    function: Mapped[str | None]
    complexity: Mapped[int | None]
    # Only dependency findings have these five
    package: Mapped[str | None]
    version: Mapped[str | None]
    # Also empty when no version has a fix
    fixed_version: Mapped[str | None]
    advisory_url: Mapped[str | None]
    # The full explanation, written in Markdown
    advisory_details: Mapped[str | None]
