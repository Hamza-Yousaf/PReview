import json
import logging
import re
import time
import traceback
from contextvars import ContextVar
from datetime import UTC, datetime

import psycopg
from fastapi import Request
from fastapi.exceptions import ResponseValidationError
from sqlalchemy.exc import DBAPIError, SQLAlchemyError

logger = logging.getLogger(__name__)

# The analysis being worked on, which is added to every log line.
# Each request and job has its own value
current_analysis: ContextVar[int | None] = ContextVar("current_analysis", default=None)

# GitHub tokens, and other tokens in headers and URLs
TOKENS = re.compile(
    r"gh[a-z]_[\w.-]+|github_pat_\w+|(?<=Bearer )\S+|(?<=token=)[^&\s]+"
)


class JsonFormatter(logging.Formatter):
    """Write each log line as JSON, without tokens or code."""

    def format(self, record: logging.LogRecord) -> str:
        line = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "analysis_id": current_analysis.get(),
            "message": hide_tokens(record.getMessage()),
        }
        if record.exc_info and record.exc_info[1]:
            line["error"] = hide_tokens(describe(record.exc_info[1]))
        return json.dumps(line)


def hide_tokens(text: str) -> str:
    return TOKENS.sub("[hidden]", text)


def describe(error: BaseException) -> str:
    """Return the error with its traceback, after the error that caused it."""
    text = "".join(traceback.format_tb(error.__traceback__))
    text += f"{type(error).__name__}: {get_message(error)}"
    cause = error.__cause__ or error.__context__
    return f"{describe(cause)}\n\n{text}" if cause else text


def get_message(error: BaseException) -> str:
    """Return the error's message, unless it can contain code from a repo."""
    if isinstance(error, DBAPIError) and error.orig:
        return get_message(error.orig)
    if isinstance(error, psycopg.Error):
        # The full message can include the row that could not be saved.
        # Connection errors have no main message, and no row either
        return error.diag.message_primary or str(error)
    if isinstance(error, SQLAlchemyError | ResponseValidationError):
        return "(message hidden, it can contain code)"
    return str(error)


def set_up_logging():
    """Send the logs of the API or the worker to the terminal as JSON."""
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=logging.INFO, handlers=[handler])
    # Its request lines have the full URL, which has GitHub's code after a login.
    # log_request replaces them
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    # httpx logs every URL too, and download links can contain a token
    logging.getLogger("httpx").setLevel(logging.WARNING)
    # Its lines about each job don't have the analysis ID, and ours do
    logging.getLogger("celery").setLevel(logging.WARNING)


async def log_request(request: Request, call_next):
    """Log each request, with the analysis ID if its URL has one."""
    match = re.match(r"/analyses/(\d+)", request.url.path)
    current_analysis.set(int(match[1]) if match else None)
    start = time.monotonic()
    response = await call_next(request)
    milliseconds = round((time.monotonic() - start) * 1000)
    # The path leaves out the part of the URL after the question mark
    logger.info(
        "%s %s returned %s in %s ms",
        request.method,
        request.url.path,
        response.status_code,
        milliseconds,
    )
    return response
