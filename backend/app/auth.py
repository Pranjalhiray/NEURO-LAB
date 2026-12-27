"""Short-lived in-memory admin sessions for the local research dashboard."""
import hashlib
import hmac
import os
import secrets
import time

from threading import RLock
from . import accounts
from fastapi import Header, HTTPException

ADMIN_SESSION_SECONDS = 30 * 60
_sessions: dict[str, tuple[float, str, str, int]] = {}
_lock = RLock()
_last_step = -1


def create_admin_session(username: str, password: str, code: str = "") -> str:
    global _last_step
    if accounts.enabled():
        role, revision = accounts.authenticate(username, password, code)
    else:
        user = os.getenv("BTDS_ADMIN_USERNAME", "")
        secret = os.getenv("BTDS_ADMIN_PASSWORD", "")
        if not user or not secret or secret == "replace-with-a-long-random-password":
            raise HTTPException(503, "Administrator access needs configuration.")
        if not (hmac.compare_digest(username.encode(), user.encode()) &
                hmac.compare_digest(password.encode(), secret.encode())):
            raise HTTPException(401, "Check your credentials and authenticator code.")
        factor = os.getenv("BTDS_ADMIN_TOTP_SECRET")
        if factor is not None:
            with _lock:
                now = int(time.time())
                if not accounts.verify_code(factor, code, now) or now//30 <= _last_step:
                    raise HTTPException(401, "Check your credentials and authenticator code.")
                _last_step = now//30
        role, revision = "admin", 0
    token = secrets.token_urlsafe(32)
    with _lock:
        active_admin_sessions_count()
        _sessions[hashlib.sha256(token.encode()).hexdigest()] = (time.time()+ADMIN_SESSION_SECONDS, username, role, revision)
    return token


def session(authorization):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Staff sign-in required.")
    digest = hashlib.sha256(authorization[7:].strip().encode()).hexdigest()
    with _lock:
        entry = _sessions.get(digest)
    if entry:
        expiry, user, role, revision = entry
        if expiry > time.time() and (not revision or accounts.current(user, revision)):
            return user, role
    with _lock:
        _sessions.pop(digest, None)
    raise HTTPException(401, "Session expired. Sign in again.")


def require_staff(authorization: str | None = Header(default=None)) -> str:
    return session(authorization)[0]


def require_admin(authorization: str | None = Header(default=None)) -> str:
    user, role = session(authorization)
    if role != "admin":
        raise HTTPException(403, "Administrator access required.")
    return user


def active_admin_sessions_count() -> int:
    with _lock:
        now = time.time()
        for key, entry in list(_sessions.items()):
            if entry[0] <= now:
                _sessions.pop(key, None)
        return sum(entry[2] == "admin" for entry in _sessions.values())


def revoke_admin_session(token: str) -> None:
    with _lock:
        _sessions.pop(hashlib.sha256(token.encode()).hexdigest(), None)
