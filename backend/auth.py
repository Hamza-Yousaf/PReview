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
from encryption import encrypt
from models import User
from settings import FRONTEND_URL, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET

CALLBACK_URL = "http://localhost:8000/auth/callback"

router = APIRouter(prefix="/auth")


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
        raise HTTPException(400, "Login could not be verified. Please try again.")

    # GitHub sends no code if the user cancels
    if code is None:
        return RedirectResponse(FRONTEND_URL)

    try:
        tokens = get_tokens(code)
        profile = get_profile(tokens["access_token"])
    except httpx.HTTPError:
        raise HTTPException(502, "Could not log in with GitHub. Please try again.")

    user = save_user(db, profile, tokens)
    request.session["user_id"] = user.id
    return RedirectResponse(FRONTEND_URL)


@router.get("/me")
def me(request: Request, db: Annotated[Session, Depends(get_db)]):
    user = db.get(User, request.session.get("user_id", 0))
    if user is None:
        raise HTTPException(401, "Not logged in")
    return {
        "username": user.username,
        "name": user.name,
        "avatar_url": user.avatar_url,
    }


def get_tokens(code: str) -> dict:
    response = httpx.post(
        "https://github.com/login/oauth/access_token",
        headers={"Accept": "application/json"},
        data={
            "client_id": GITHUB_CLIENT_ID,
            "client_secret": GITHUB_CLIENT_SECRET,
            "code": code,
            "redirect_uri": CALLBACK_URL,
        },
    )
    response.raise_for_status()
    tokens = response.json()
    # GitHub reports a bad code or secret with a 200 status
    if "error" in tokens:
        raise HTTPException(502, f"GitHub login failed: {tokens['error']}")
    return tokens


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
    user.encrypted_access_token = encrypt(tokens["access_token"])
    user.encrypted_refresh_token = encrypt(tokens["refresh_token"])
    user.access_token_expires_at = datetime.now(UTC) + timedelta(
        seconds=tokens["expires_in"]
    )
    db.commit()
    return user
