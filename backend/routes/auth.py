import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from encryption import decrypt, encrypt
from models import User
from settings import FRONTEND_URL, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET

CALLBACK_URL = "http://localhost:8000/auth/callback"

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth")


def get_current_user(
    request: Request, db: Annotated[Session, Depends(get_db)]
) -> User:
    user = db.get(User, request.session.get("user_id", 0))
    # Checking the token means an old cookie stops working after logout
    if user is None or user.encrypted_access_token is None:
        raise HTTPException(401, "Please log in to continue.")
    return user


# Routes that need a login take this as a parameter
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/login")
def login(request: Request):
    state = secrets.token_urlsafe(32)
    request.session["state"] = state
    query = urlencode(
        {
            "client_id": GITHUB_CLIENT_ID,
            "redirect_uri": CALLBACK_URL,
            "state": state,
        }
    )
    return RedirectResponse(f"https://github.com/login/oauth/authorize?{query}")


@router.get("/callback")
def callback(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    code: str | None = None,
    state: str | None = None,
):
    # A wrong state means the login didn't start in this browser
    saved_state = request.session.pop("state", None)
    if saved_state is None or state != saved_state:
        return login_failed("expired")

    # GitHub sends no code if the user cancels
    if code is None:
        return RedirectResponse(FRONTEND_URL)

    try:
        tokens = request_tokens({"code": code, "redirect_uri": CALLBACK_URL})
        if "error" in tokens:
            logger.error("GitHub refused the login: %s", tokens["error"])
            return login_failed("github")
        profile = get_profile(tokens["access_token"])
    except httpx.HTTPError:
        logger.exception("Could not log in with GitHub")
        return login_failed("github")

    user = save_user(db, profile, tokens)
    request.session["user_id"] = user.id
    return RedirectResponse(FRONTEND_URL)


def login_failed(reason: str) -> RedirectResponse:
    """Go back to the login page, which explains the reason.

    The browser opened the callback itself, so it would show an error as plain JSON.
    """
    return RedirectResponse(f"{FRONTEND_URL}?login_error={reason}")


@router.get("/me")
def me(user: CurrentUser):
    return {
        "username": user.username,
        "name": user.name,
        "avatar_url": user.avatar_url,
    }


@router.post("/logout", status_code=204)
def logout(
    request: Request, user: CurrentUser, db: Annotated[Session, Depends(get_db)]
):
    clear_tokens(user)
    db.commit()
    request.session.clear()


def get_access_token(
    user: CurrentUser, db: Annotated[Session, Depends(get_db)]
) -> str:
    """Return a working GitHub token, refreshing it first if it has expired."""
    if token_expired(user):
        # A refresh token only works once, so lock the user while using it.
        # Other requests wait here, then find the new tokens.
        db.refresh(user, with_for_update=True)
        if token_expired(user):
            refresh_tokens(user)
        db.commit()

    # The user logged out, or GitHub refused to refresh
    if user.encrypted_access_token is None:
        raise HTTPException(401, "Your login has ended. Please log in again.")
    return decrypt(user.encrypted_access_token)


def token_expired(user: User) -> bool:
    if user.access_token_expires_at is None:
        return False
    # Refresh a minute early so the token doesn't expire while in use
    return user.access_token_expires_at < datetime.now(UTC) + timedelta(minutes=1)


def refresh_tokens(user: User) -> None:
    assert user.encrypted_refresh_token is not None
    try:
        tokens = request_tokens(
            {
                "grant_type": "refresh_token",
                "refresh_token": decrypt(user.encrypted_refresh_token),
            }
        )
    except httpx.HTTPError:
        raise HTTPException(502, "Could not reach GitHub. Please try again.")

    if "error" in tokens:
        clear_tokens(user)
    else:
        set_tokens(user, tokens)


def request_tokens(data: dict) -> dict:
    """Ask GitHub for tokens. A refused request returns a dict with "error"."""
    response = httpx.post(
        "https://github.com/login/oauth/access_token",
        headers={"Accept": "application/json"},
        data={
            "client_id": GITHUB_CLIENT_ID,
            "client_secret": GITHUB_CLIENT_SECRET,
            **data,
        },
    )
    response.raise_for_status()
    return response.json()


def get_profile(access_token: str) -> dict:
    response = httpx.get(
        "https://api.github.com/user",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    response.raise_for_status()
    return response.json()


def save_user(db: Session, profile: dict, tokens: dict) -> User:
    user = db.scalar(select(User).where(User.github_id == profile["id"]))
    if user is None:
        user = User(github_id=profile["id"])
        db.add(user)

    user.username = profile["login"]
    user.name = profile["name"]
    user.avatar_url = profile["avatar_url"]
    set_tokens(user, tokens)
    db.commit()
    return user


def set_tokens(user: User, tokens: dict) -> None:
    user.encrypted_access_token = encrypt(tokens["access_token"])
    user.encrypted_refresh_token = encrypt(tokens["refresh_token"])
    user.access_token_expires_at = datetime.now(UTC) + timedelta(
        seconds=tokens["expires_in"]
    )


def clear_tokens(user: User) -> None:
    user.encrypted_access_token = None
    user.encrypted_refresh_token = None
    user.access_token_expires_at = None
