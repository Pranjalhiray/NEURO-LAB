# Staff access and privacy

## Access modes

Render defaults to restricted mode. For a local restricted installation set BTDS_ACCESS_MODE=restricted. Configure the PostgreSQL staff directory and factors below before deployment. Without the directory, restricted staff sign-in fails closed. Authorization is checked at the API. Only provisioned staff can analyze images in restricted mode. Members can preview their own 2D images locally. Self-registration does not confer staff access or prove patient identity.

To enable ordinary member accounts on Render set BTDS_USER_DATABASE_URL to a PostgreSQL connection with permission to create and update lab_users. Without that setting, the hosted service shows only staff login. Local member accounts use data/users.sqlite3 unless a PostgreSQL connection is supplied. Keep the SQLite file private. The member table holds a pseudonymous username, Argon2 hash, session token digest and expiration. Signing in replaces the previous session. Account deletion removes that record. Hospital patient records are outside this workflow.

On a local workstation open mode is the  default. It allows signed-in member analysis and the single administrator below. Do not use open mode for a hospital installation. Both modes are limited to research with de-identified data. Clinical report release, patient verification, assigned case access, site isolation and clinical validation are pending.

## Single administrator

Use a fresh password for BTDS_ADMIN_PASSWORD and set BTDS_ADMIN_USERNAME in the service environment. Rotate any password previously shared in screenshots. Install backend/requirements.txt into the local virtual environment before using these features.

To enable two-factor login, create a unique 32-character Base32 secret in a private terminal with the following command. Keep it out of Git and chats.

    python -c "import pyotp; print(pyotp.random_base32())"

Add this key manually to your authenticator app as a time-based account (six digits, 30 seconds, SHA-1). Save it securely for recovery. Set BTDS_ADMIN_TOTP_SECRET to the same key in the service environment and redeploy. Enter the current code with each password. Without this variable the single administrator uses password-only login. Replay protection in this mode resets on restart.

## Optional PostgreSQL staff directory

Use a dedicated PostgreSQL database. Set BTDS_DATABASE_URL in a private management environment first. Use a secure connection with certificate verification when connecting over a public network. From the repository root run the following commands with the virtual environment active. Each prompts for a new password.

    python -m backend.app.accounts owner admin
    python -m backend.app.accounts reviewer researcher

These commands create the tables and insert or update staff. Updating a user changes their password and role, re-enables the user and invalidates earlier sessions on their next request. Generate a separate authenticator key for each person using the command above. Enroll each user privately. Configure BTDS_TOTP_OWNER and BTDS_TOTP_REVIEWER on the service. Use the uppercase staff ID after BTDS_TOTP_.

After provisioning, set BTDS_DATABASE_URL on the service and redeploy. Database mode uses only provisioned accounts and requires authenticator codes. Keep management credentials separate. The runtime role needs SELECT on lab_staff, UPDATE on lab_staff.last_step, and SELECT, INSERT and DELETE on lab_access. Use a management role for provisioning. To revoke a staff account run

    python -m backend.app.accounts reviewer disable

Researchers have read access to aggregate evaluation results. Only admins can view operational totals, sign-in history, inspect metadata through the API or rerun local evaluation. Hosted evaluation reruns are disabled. Sessions last 30 minutes and live in one API process. Keep a single worker with this implementation.

## Data handling

PostgreSQL stores staff IDs, Argon2 password hashes, roles, account state, authenticator environment key names, replay counters and sign-in events. The dashboard shows up to 20 attempts within 30 days. Older events are deleted on the next completed database login attempt. For a strict deletion deadline schedule a database cleanup job independently and review backup retention. No uploaded scans, predictions or patient profiles are written to these tables.

Member history is off by default. When enabled, up to five model labels and times stay in browser memory. The app stores only theme and language preferences in local storage. Uploading sends the original file contents, which can include embedded metadata. Use only public de-identified examples. The deployment provider may retain operational logs separately.

Bundled metrics are historical BRISC results paired with the current package at packaging time. Checksums prevent displaying those bundled reports after the weights or metadata change. They do not independently prove training provenance. Locally generated reports take precedence.
