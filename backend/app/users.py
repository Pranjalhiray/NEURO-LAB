"""Private user accounts, separate from staff."""
import hashlib
import os
import secrets
from pathlib import Path
import sqlite3
import time
from contextlib import contextmanager

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from .config import PROJECT_ROOT

router = APIRouter(prefix="/api/user")
hasher = PasswordHasher(memory_cost=19456, time_cost=2, parallelism=1)
dummy = hasher.hash(secrets.token_urlsafe(32))
TTL = 1800


class Credentials(BaseModel):
    username: str = Field(pattern=r"^[a-zA-Z0-9_]{3,32}$")
    password: str = Field(min_length=12, max_length=128)


@contextmanager
def database():
    url = os.getenv("BTDS_USER_DATABASE_URL")
    if url:
        import psycopg
        db = psycopg.connect(url, connect_timeout=4)
    else:
        if os.getenv("RENDER") or os.getenv("BTDS_HOSTED") == "true":
            raise HTTPException(503, "Account storage is unavailable. Contact the administrator.")
        path = Path(os.getenv("BTDS_USER_DB_FILE") or PROJECT_ROOT / "data/users.sqlite3")
        path.parent.mkdir(exist_ok=True, parents=True)
        db = sqlite3.connect(path)
    try:
        with db:
            def query(sql, values=()):
                return db.execute(sql.replace("?", "%s") if url else sql, values)
            query("""CREATE TABLE IF NOT EXISTS lab_users (
              username TEXT PRIMARY KEY, password_hash TEXT NOT NULL,
              session_hash TEXT UNIQUE, expires BIGINT DEFAULT 0)""")
            yield query
    finally:
        db.close()


@router.post("/signup")
def signup(payload: Credentials):
    username = payload.username.lower()
    with database() as query:
        inserted = query("INSERT INTO lab_users(username,password_hash) VALUES (?,?) ON CONFLICT(username) DO NOTHING",
                         (username, hasher.hash(payload.password)))
        if not inserted.rowcount:
            raise HTTPException(409, "Choose another username.")
    return {"ok": True}


@router.post("/login")
def login(payload: Credentials):
    username = payload.username.lower()
    with database() as query:
        row = query("SELECT password_hash FROM lab_users WHERE username=?", (username,)).fetchone()
        try:
            hasher.verify(row[0] if row else dummy, payload.password)
        except VerificationError:
            raise HTTPException(401, "Incorrect username or password.")
        if not row:
            raise HTTPException(401, "Incorrect username or password.")
        token = secrets.token_urlsafe(32)
        query("UPDATE lab_users SET session_hash=?, expires=? WHERE username=? AND password_hash=?",
              (hashlib.sha256(token.encode()).hexdigest(), int(time.time()) + TTL, username, row[0]))
    return {"username": username, "token": token, "expires_in": TTL}


def update(sql, authorization, args=()):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Please log in.")
    digest = hashlib.sha256(authorization[7:].encode()).hexdigest()
    with database() as query:
        if not query(sql + " WHERE session_hash=? AND expires>?", (*args, digest, int(time.time()))).rowcount:
            raise HTTPException(401, "Please log in again.")
    return {"ok": True}


def require_member(authorization):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Please log in.")
    digest = hashlib.sha256(authorization[7:].encode()).hexdigest()
    with database() as query:
        if not query("SELECT 1 FROM lab_users WHERE session_hash=? AND expires>?", (digest, int(time.time()))).fetchone():
            raise HTTPException(401, "Please log in again.")


@router.post("/logout")
def logout(authorization: str | None = Header(None)):
    return update("UPDATE lab_users SET session_hash=NULL, expires=0", authorization)


@router.post("/delete")
def delete_account(authorization: str | None = Header(None)):
    return update("DELETE FROM lab_users", authorization)
