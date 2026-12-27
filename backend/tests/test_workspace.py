import os
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch

import pyotp
from fastapi.testclient import TestClient

from backend.app import auth, main


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.factor = pyotp.random_base32()
        env = patch.dict(os.environ, BTDS_ADMIN_USERNAME="test", BTDS_ADMIN_PASSWORD="temporary-test-only",
                         BTDS_ADMIN_TOTP_SECRET=self.factor, BTDS_DATABASE_URL="", BTDS_HOSTED="true", BTDS_ACCESS_MODE="open")
        env.start()
        self.addCleanup(env.stop)
        self.client = TestClient(main.app)
        self.addCleanup(self.client.close)
        for window in main._windows.values():
            window.clear()

    def test_staff_access(self):
        path = "/api/auth/admin/login"
        credentials = dict(username="test", password="temporary-test-only")
        with patch.object(auth, "_last_step", -1):
            self.assertEqual(self.client.post(path, json=credentials).status_code, 401)
            credentials["code"] = pyotp.TOTP(self.factor).now()
            response = self.client.post(path, json=credentials)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(self.client.post(path, json=credentials).status_code, 401)
        headers = {"Authorization": "Bearer " + response.json()["access_token"]}
        dashboard = self.client.get("/api/admin/activity", headers=headers)
        self.assertEqual(dashboard.status_code, 200)
        self.assertNotIn("recent", dashboard.json())
        self.assertEqual(dashboard.headers["cache-control"], "no-store")
        self.assertEqual(self.client.post("/api/evaluation/run", headers=headers).status_code, 403)
        self.assertEqual(self.client.post("/api/auth/admin/logout", headers=headers).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/activity", headers=headers).status_code, 401)

    def test_researcher_permissions(self):
        with patch.object(auth.accounts, "enabled", return_value=True), patch.object(
                auth.accounts, "authenticate", return_value=("researcher", 1)), patch.object(
                auth.accounts, "current", return_value=True) as current:
            token = auth.create_admin_session("research", "test")
            headers = {"Authorization": "Bearer " + token}
            self.assertEqual(self.client.get("/api/evaluation", headers=headers).status_code, 200)
            self.assertEqual(self.client.get("/api/admin/activity", headers=headers).status_code, 403)
            current.return_value = False
            self.assertEqual(self.client.get("/api/evaluation", headers=headers).status_code, 401)

    def test_restricted_access(self):
        with patch.dict(os.environ, BTDS_ACCESS_MODE="restricted"):
            self.assertTrue(self.client.get("/api/access").json()["restricted"])
            self.assertEqual(self.client.post("/api/analyze", files={"file": ("a.png", b"x")}).status_code, 401)
            self.assertEqual(self.client.post("/api/auth/admin/login", json={"username":"test","password":"temporary-test-only"}).status_code, 503)
            with patch.object(auth.accounts, "enabled", return_value=True):
                response = self.client.post("/api/analyze", headers={"Authorization":"Bearer invalid"},
                                            files={"file": ("a.png", b"x")})
                self.assertEqual(response.status_code, 401)

    def test_member_analysis_and_logout(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(
            os.environ, BTDS_USER_DATABASE_URL="", BTDS_USER_DB_FILE=str(Path(folder)/"qa.sqlite3"),
            BTDS_HOSTED="false", RENDER=""
        ):
            data = {"username":"reviewer1", "password":"temporary-account-check"}
            self.assertEqual(self.client.post("/api/user/signup", json=data).status_code, 200)
            response = self.client.post("/api/user/login", json=data)
            self.assertNotIn("samples", response.json())
            headers = {"Authorization":"Bearer " + response.json()["token"]}
            bad_image = {"file":("scan.png", b"invalid")}
            self.assertEqual(self.client.post("/api/analyze", headers=headers, files=bad_image).status_code, 400)
            self.assertEqual(self.client.get("/api/admin/activity", headers=headers).status_code, 401)
            self.assertEqual(self.client.post("/api/user/logout", headers=headers).status_code, 200)
            self.assertEqual(self.client.post("/api/analyze", headers=headers, files=bad_image).status_code, 401)

    def test_limits(self):
        for _ in range(12):
            self.assertEqual(self.client.post("/api/auth/admin/login", json={"username":"test","password":"bad"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/admin/login", json={}).status_code, 429)
        self.assertEqual(self.client.post("/api/analyze", files={"file":("sample.png", b"x")}).status_code, 401)
        self.client.headers["Authorization"] = "Bearer " + auth.create_admin_session("test", "temporary-test-only", pyotp.TOTP(self.factor).now())
        with patch.object(main, "_processing", True):
            self.assertEqual(self.client.post("/api/analyze", files={"file":("sample.png", b"x")}).status_code, 503)
        self.assertEqual(self.client.post("/api/analyze", files={"file":("sample.png", b"x")}).status_code, 400)
