"""Enroll the local administrator from a private terminal."""
import os
from getpass import getpass

import pyotp

from .config import PROJECT_ROOT


def main():
    name = "BTDS_ADMIN_TOTP_SECRET"
    if os.getenv("BTDS_DATABASE_URL") or os.getenv("BTDS_ACCESS_MODE", "open") != "open":
        raise SystemExit("Use the staff directory setup in docs/STAFF.md.")
    if name in os.environ:
        raise SystemExit("An authenticator setting already exists. No changes made.")
    path = PROJECT_ROOT / ".env"
    original = path.read_bytes()
    key = pyotp.random_base32()
    print("Google Authenticator > + > Enter a setup key")
    print("Account: NEURO/LAB local admin    Type: Time based")
    print("Private setup key:", key)
    print("Save this key in your password manager for recovery. Do not share it.")
    otp = pyotp.TOTP(key)
    for _ in range(3):
        code = getpass("Enter the six digits from your phone (blank to cancel): ").strip()
        if not code:
            break
        if len(code) == 6 and code.isascii() and code.isdigit() and otp.verify(code):
            if path.read_bytes() != original:
                raise SystemExit("Settings changed. Restart enrollment.")
            with path.open("ab") as settings:
                settings.write(f"\n{name}={key}\n".encode("ascii"))
            print("Enabled. Restart the local API and sign in with a fresh code.")
            return
        print("Code did not match. Check automatic time on your phone.")
    print("No changes saved. Remove the unfinished account from your phone.")


if __name__ == "__main__":
    main()
