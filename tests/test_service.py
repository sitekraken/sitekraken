"""Integration suite. Point only at the isolated benchmark gateway."""

import json
import os
import secrets
import time
import unittest

import httpx


class ServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        assert os.getenv("SKBENCH") == "yes"
        cls.http = httpx.Client(base_url="http://gateway:8080")
        cls.password = secrets.token_urlsafe()
        cls.users = []
        for _ in range(2):
            email = secrets.token_hex(10) + "@example.org"
            r = cls.http.post(
                "/api/register", json={"email": email, "password": cls.password}
            )
            r.raise_for_status()
            cls.users.append((email, {"Authorization": "Bearer " + r.json()["token"]}))
        cls.admin = cls.users[0][1]
        cls.viewer = cls.users[1][1]
        cls.origin = {"Origin": "https://example.org", "Content-Type": "text/plain"}
        cls.config = {
            "name": "Test",
            "origins": [cls.origin["Origin"]],
            "feedback": True,
            "mcp": True,
        }
        cls.key = cls.http.put(
            "/api/sites/new", headers=cls.admin, json=cls.config
        ).json()["id"]
        cls.path = "/collect/" + cls.key

    def test_bounce(self):
        key = self.http.put(
            "/api/sites/new", headers=self.admin, json=self.config
        ).json()["id"]
        path = "/collect/" + key

        def signal(kind, tab, landing="/"):
            return {"kind": kind, "tab": tab * 24, "path": landing}

        events = [
            signal("visit", "a"),
            signal("visit", "a"),
            signal("visit", "b", "/docs"),
            signal("engaged", "b"),
            signal("engaged", "c"),
        ]
        self.assertEqual(
            self.http.post(path, headers=self.origin, json=events).status_code, 202
        )
        time.sleep(11)
        report = self.http.get("/api/report/" + key, headers=self.admin).json()
        self.assertEqual(
            [(r["visits"], r["bounces"]) for r in report["bounce_days"]], [(2, 1)]
        )
        self.assertEqual(
            {r["label"]: r["bounces"] for r in report["landings"]}, {"/": 1, "/docs": 0}
        )
        self.assertEqual(report["total"][0]["views"], 0)

    def test_access(self):
        self.assertEqual(self.http.get("/api/sites").status_code, 401)
        self.assertEqual(self.http.get("/internal/reports").status_code, 404)
        self.assertEqual(self.http.get(self.path).status_code, 403)
        self.assertEqual(
            self.http.get(
                self.path, headers={"Origin": "https://example.org.evil.test"}
            ).status_code,
            403,
        )
        settings = self.http.get(self.path, headers=self.origin).json()
        self.assertFalse(settings["cookies"])
        self.assertNotIn("origins", settings)
        self.assertEqual(
            self.http.post(
                self.path,
                headers=self.origin,
                json={"kind": "page", "journey": "b" * 32, "seq": 1, "path": "/"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.http.post(
                self.path,
                headers=self.origin,
                json={"kind": "enabled", "target": "Larger text", "path": "/"},
            ).status_code,
            400,
        )

    def test_session(self):
        result = self.http.post(
            "/api/session", json={"email": self.users[0][0], "password": self.password}
        )
        session = {"Authorization": "Bearer " + result.json()["token"]}
        self.assertEqual(self.http.get("/api/sites", headers=session).status_code, 200)
        self.assertEqual(
            self.http.delete("/api/session", headers=session).status_code, 204
        )
        self.assertEqual(self.http.get("/api/sites", headers=session).status_code, 401)

    def test_feedback_limits(self):
        for n in range(6):
            result = self.http.post(
                self.path,
                headers=self.origin,
                json={"kind": "feedback", "path": "/", "message": "example"},
            )
            self.assertEqual(result.status_code, 202 if n < 5 else 429)
        self.assertIn("retry-after", result.headers)
        self.assertEqual(
            result.headers["access-control-allow-origin"], self.origin["Origin"]
        )
        self.assertEqual(
            self.http.post(
                self.path, headers=self.origin, json={"kind": "view", "path": "/"}
            ).status_code,
            202,
        )

    def test_team(self):
        team = "/api/team/" + self.key
        report = "/api/report/" + self.key
        self.assertEqual(self.http.get(report, headers=self.viewer).status_code, 403)
        code = self.http.post(
            team, headers=self.admin, json={"email": self.users[1][0], "role": "viewer"}
        ).json()
        for who, status in ((self.admin, 400), (self.viewer, 200), (self.viewer, 400)):
            self.assertEqual(
                self.http.post("/api/join", headers=who, json=code).status_code, status
            )
        self.assertEqual(self.http.get(report, headers=self.viewer).status_code, 200)
        self.assertEqual(self.http.get(team, headers=self.viewer).status_code, 403)
        self.assertEqual(
            self.http.put(
                "/api/sites/" + self.key, headers=self.viewer, json=self.config
            ).status_code,
            403,
        )
        self.assertEqual(
            self.http.get("/api/sites", headers=self.viewer).json()[self.key],
            {"name": "Test", "role": "viewer"},
        )
        account = next(
            m["id"]
            for m in self.http.get(team, headers=self.admin).json()["members"]
            if m["role"] == "viewer"
        )
        self.assertEqual(
            self.http.put(
                team + "/" + str(account), headers=self.admin, json={"role": "admin"}
            ).status_code,
            200,
        )
        self.assertEqual(self.http.get(team, headers=self.viewer).status_code, 200)
        self.assertEqual(
            self.http.delete(team + "/" + str(account), headers=self.admin).status_code,
            200,
        )
        self.assertEqual(self.http.get(report, headers=self.viewer).status_code, 403)

    def test_presence(self):
        for action, count in [("pulse", 1), ("pulse", 1), ("leave", 0)]:
            self.assertEqual(
                self.http.post(
                    self.path,
                    headers=self.origin,
                    json={"kind": action, "path": "/", "tab": "a" * 24},
                ).status_code,
                202,
            )
            self.assertEqual(
                self.http.get("/api/live/" + self.key, headers=self.admin).json(), count
            )

    def test_history_and_consent(self):
        event = {"kind": "consent", "target": "Allowed", "path": "/"}
        self.assertEqual(
            self.http.post(self.path, headers=self.origin, json=event).status_code, 400
        )
        key = self.http.put(
            "/api/sites/new",
            headers=self.admin,
            json={**self.config, "cookies": True, "banner": True},
        ).json()["id"]
        history = "/api/history/" + key
        self.assertEqual(self.http.get(history).status_code, 401)
        self.assertEqual(self.http.get(history, headers=self.viewer).status_code, 403)
        result = self.http.post(
            "/collect/" + key,
            headers=self.origin,
            json=[
                event,
                {**event, "target": "Declined"},
                {"kind": "view", "path": "/"},
            ],
        )
        self.assertEqual(result.status_code, 202)
        for _ in range(30):
            data = self.http.get(history, headers=self.admin).json()
            if data:
                break
            time.sleep(0.2)
        self.assertEqual(len(data), 1)
        self.assertEqual(set(data[0]), {"day", "views"})
        self.assertEqual(data[0]["views"], 1)
        report = self.http.get("/api/report/" + key, headers=self.admin).json()
        self.assertEqual(
            {r["label"]: r["n"] for r in report["widgets"]},
            {"Allowed": 1, "Declined": 1},
        )

    def test_mcp(self):
        path = "/bridge/mcp"
        self.assertEqual(self.http.post(path, headers=self.admin).status_code, 401)
        headers = {
            "Authorization": "Bearer " + os.environ["TEST_TOKEN"],
            "Accept": "application/json, text/event-stream",
        }
        result = self.http.post(
            path,
            headers=headers,
            json={
                "jsonrpc": "2.0",
                "method": "tools/call",
                "params": {
                    "name": "analytics",
                    "arguments": {"site": self.key, "days": 7},
                },
                "id": 1,
            },
        )
        self.assertEqual(result.status_code, 200)
        data = result.json()["result"]
        self.assertFalse(data["isError"], str(data)[:160])
        payload = data.get("structuredContent") or json.loads(
            data["content"][0]["text"]
        )
        self.assertIn("total", payload)
        self.assertNotIn("feedback", payload)
        self.assertNotIn("journeys", payload)
        history = self.http.post(
            path,
            headers=headers,
            json={
                "jsonrpc": "2.0",
                "method": "tools/call",
                "params": {"name": "traffic_history", "arguments": {"site": self.key}},
                "id": 2,
            },
        )
        self.assertFalse(history.json()["result"]["isError"])


if __name__ == "__main__":
    unittest.main()
