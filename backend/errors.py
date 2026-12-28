import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

# Rate limits, and problems with PReview, GitHub, Redis or the database.
# The others would only happen again
RETRY_STATUSES = {429, 500, 502, 503}


def add_error_handlers(app: FastAPI):
    """Make the API return every error in the same format."""
    app.middleware("http")(catch_unexpected_errors)
    # FastAPI's own HTTPException is a kind of Starlette's, which is also used
    # for unknown addresses
    app.add_exception_handler(StarletteHTTPException, handle_http_error)
    app.add_exception_handler(RequestValidationError, handle_invalid_values)
    app.add_exception_handler(OperationalError, handle_database_down)


def to_response(status: int, detail: str, headers=None) -> JSONResponse:
    content = {"detail": detail, "retry": status in RETRY_STATUSES}
    return JSONResponse(content, status, headers)


async def handle_http_error(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, StarletteHTTPException)
    if error.status_code >= 500:
        logger.error("Request failed: %s", error.detail, exc_info=error)
    return to_response(error.status_code, error.detail, error.headers)


async def handle_invalid_values(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, RequestValidationError)
    # The last part of the location is the name of the value
    names = ", ".join(str(problem["loc"][-1]) for problem in error.errors())
    return to_response(422, f"These values are not valid: {names}.")


async def handle_database_down(request: Request, error: Exception) -> JSONResponse:
    logger.error("The database failed", exc_info=error)
    return to_response(
        503, "Could not use the database. Check that it is running, then try again."
    )


# FastAPI can also handle these, but its answer would skip the CORS middleware
# and the browser would hide it from the frontend
async def catch_unexpected_errors(request: Request, call_next):
    try:
        return await call_next(request)
    except Exception:
        logger.exception("Unexpected error")
        return to_response(
            500, "Something went wrong in PReview. Try again, or check the API's logs."
        )


def get_reason(error: Exception) -> str:
    """Describe why an analysis failed, for the user."""
    # These were written for the user, such as when GitHub can't be reached
    if isinstance(error, HTTPException):
        return error.detail
    return (
        "Something went wrong during the analysis. "
        "Start a new one to try again, or check the worker's logs."
    )
