"""Optional PostgreSQL staff accounts. No guest data enters this module."""
import os
import time
from contextlib import contextmanager
from datetime import datetime, timezone

from fastapi import HTTPException


def enabled():
    return bool(os.getenv("BTDS_DATABASE_URL"))


@contextmanager
def connection():
    import psycopg
    try:
        with psycopg.connect(os.environ["BTDS_DATABASE_URL"], connect_timeout=4,
                             options="-c statement_timeout=4000") as db:
            yield db
    except psycopg.Error as exc:
        raise HTTPException(503, "Staff account service unavailable.") from exc


def verify_code(secret, code, now):
    import pyotp
    if not secret or len(secret) < 32:
        raise HTTPException(503, "Authenticator setup required.")
    try:
        return pyotp.TOTP(secret).verify(code, for_time=datetime.fromtimestamp(now, timezone.utc))
    except (ValueError, TypeError):
        raise HTTPException(503, "Check authenticator configuration.")


def authenticate(username, password, code):
    from argon2 import PasswordHasher
    from argon2.exceptions import VerificationError
    now = int(time.time())
    with connection() as db:
        row = db.execute("SELECT password_hash, role, revision, factor_key FROM lab_staff WHERE username=%s AND enabled", (username,)).fetchone()
        hasher = PasswordHasher(memory_cost=19456, time_cost=2, parallelism=1)
        try:
            if row:
                valid = hasher.verify(row[0], password)
            else:
                # Keep the password work comparable for unknown staff IDs.
                hasher.hash(password)
                valid = False
        except VerificationError:
            valid = False
        if valid and verify_code(os.getenv(row[3]), code, now):
            valid = db.execute("UPDATE lab_staff SET last_step=%s WHERE username=%s AND revision=%s AND enabled AND last_step<%s",
                               (now//30, username, row[2], now//30)).rowcount == 1
        else:
            valid = False
        db.execute("INSERT INTO lab_access (staff, success) VALUES (%s,%s)", (username if row else None, valid))
        db.execute("DELETE FROM lab_access WHERE occurred < now() - interval '30 days'")
    if not valid:
        raise HTTPException(401, "Check your credentials and authenticator code.")
    return row[1], row[2]


def current(username, revision):
    with connection() as db:
        return db.execute("SELECT 1 FROM lab_staff WHERE username=%s AND enabled AND revision=%s",
                          (username, revision)).fetchone() is not None


def recent():
    with connection() as db:
        return [{"at": at.isoformat(), "staff": staff, "success": success}
                for at, staff, success in db.execute("SELECT occurred,staff,success FROM lab_access WHERE occurred >= now() - interval '30 days' ORDER BY occurred DESC LIMIT 20")]


if __name__ == "__main__":
    import argparse
    import getpass
    import re
    from argon2 import PasswordHasher
    from . import config  # Load the local environment for the management command.
    parser = argparse.ArgumentParser()
    parser.add_argument("username")
    parser.add_argument("role", choices=["admin", "researcher", "disable"])
    args = parser.parse_args()
    if not enabled() or not re.fullmatch("[a-z0-9_]{1,40}", args.username):
        parser.error("Set BTDS_DATABASE_URL and use a lowercase staff ID (letters, digits, underscores).")
    with connection() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS lab_staff (
          username text PRIMARY KEY, password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('admin','researcher')),
          factor_key text UNIQUE NOT NULL, enabled boolean DEFAULT true, revision bigint DEFAULT 1, last_step bigint DEFAULT -1)""")
        db.execute("""CREATE TABLE IF NOT EXISTS lab_access (
          occurred timestamptz DEFAULT now(), staff text, success boolean NOT NULL)""")
        if args.role == "disable":
            db.execute("UPDATE lab_staff SET enabled=false, revision=revision+1 WHERE username=%s", (args.username,))
        else:
            key = "BTDS_TOTP_" + args.username.upper()
            password = getpass.getpass("New password (at least 16 characters): ")
            if not 16 <= len(password) <= 256 or password != getpass.getpass("Repeat password: "):
                parser.error("Password length or confirmation failed.")
            hashed = PasswordHasher(memory_cost=19456, time_cost=2, parallelism=1).hash(password)
            db.execute("""INSERT INTO lab_staff(username,password_hash,role,factor_key) VALUES (%s,%s,%s,%s)
                        ON CONFLICT(username) DO UPDATE SET password_hash=excluded.password_hash,
                        role=excluded.role, enabled=true, revision=lab_staff.revision+1""",
                       (args.username, hashed, args.role, key))
            print("Configure the account's authenticator secret on the server as", key)
