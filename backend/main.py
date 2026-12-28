from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis import Redis
from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.middleware.sessions import SessionMiddleware

import analyses
import auth
import pulls
import repos
from database import get_db
from errors import add_error_handlers
from logs import log_request, set_up_logging
from settings import FRONTEND_URL, SESSION_SECRET
from worker import REDIS_URL, celery_app

set_up_logging()

app = FastAPI()
redis_client = Redis.from_url(REDIS_URL)

# Each middleware wraps the ones added before it, so CORS also covers the errors
add_error_handlers(app)
app.middleware("http")(log_request)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    # Lets the frontend send the session cookie
    allow_credentials=True,
)
# Signs the cookie so it can't be changed, and hides it from JavaScript
app.add_middleware(SessionMiddleware, secret_key=SESSION_SECRET)

app.include_router(auth.router)
app.include_router(repos.router)
app.include_router(pulls.router)
app.include_router(analyses.router)


@app.get("/health")
def health(db: Annotated[Session, Depends(get_db)]):
    try:
        db.execute(text("SELECT 1"))
        database = "ok"
    except SQLAlchemyError:
        database = "error"

    try:
        redis_client.ping()
        redis = "ok"
        # Returns a reply from each running worker
        worker = "ok" if celery_app.control.ping() else "error"
    except RedisError:
        redis = "error"
        # The worker can only be reached through Redis
        worker = "error"

    return {"api": "ok", "database": database, "redis": redis, "worker": worker}
