"""Integration suite. Point only at the isolated benchmark gateway."""

import asyncio
import base64
import hashlib
import json
import os
import secrets
import time
import unittest
from urllib.parse import parse_qs, urlsplit

import httpx


class ServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        assert os.getenv("SKBENCH") == "yes"
        cls.http = httpx.Client(base_url="http://gateway:8080")
        cls.password = os.environ["TEST_OWNER_PASSWORD"]
        email = "owner@example.org"
        endpoint = (
            "/api/register"
            if cls.http.get("/api/registration").json()["setup"]
            else "/api/session"
        )
        credentials = {"email": email, "password": cls.password}
        if endpoint == "/api/register":
            credentials["registration_key"] = os.environ["REGISTRATION_KEY"]
        token = cls.http.post(endpoint, json=credentials).json()["token"]
        cls.admin = {"Authorization": "Bearer " + token}
        cls.users = [(email, cls.admin)]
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
        email = secrets.token_hex(10) + "@example.org"
        other = cls.http.put(
            "/api/sites/new", headers=cls.admin, json=cls.config
        ).json()["id"]
        code = cls.http.post(
            "/api/team/" + other,
            headers=cls.admin,
            json={"email": email, "role": "viewer"},
        ).json()["code"]
        result = cls.http.post(
            "/api/register",
            json={
                "email": email,
                "password": secrets.token_urlsafe(),
                "invitation": code,
            },
        ).json()
        cls.viewer = {"Authorization": "Bearer " + result["token"]}
        cls.users.append((email, cls.viewer))

    def test_profile_preferences(self):
        path = "/api/account"
        before = self.http.get(path, headers=self.viewer).json()
        self.assertEqual(self.http.patch(path, json={"theme": "dark"}).status_code, 401)
        try:
            result = self.http.patch(
                path,
                headers=self.viewer,
                json={"display_name": " Report viewer ", "theme": "dark"},
            )
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["display_name"], "Report viewer")
            self.assertEqual(result.json()["theme"], "dark")
            self.assertFalse(result.json()["owner"])
            self.assertEqual(
                self.http.patch(
                    path, headers=self.viewer, json={"avatar": "invalid"}
                ).status_code,
                422,
            )
            self.assertEqual(
                self.http.patch(
                    path, headers=self.viewer, json={"email": "other@example.org"}
                ).status_code,
                422,
            )
            self.assertNotEqual(
                self.http.get(path, headers=self.admin).json()["display_name"],
                "Report viewer",
            )
        finally:
            self.http.patch(
                path,
                headers=self.viewer,
                json={"display_name": before["display_name"], "theme": before["theme"]},
            ).raise_for_status()

    def test_widget_brand_links_and_alert_defaults(self):
        path = "/api/sites/new"
        for field in ("brand_url", "accessibility_brand_url"):
            response = self.http.put(
                path,
                headers=self.admin,
                json={**self.config, field: "javascript:alert(1)"},
            )
            self.assertEqual(response.status_code, 422)
        links = {
            "brand_url": "https://example.org/feedback",
            "accessibility_brand_url": "https://example.org/accessibility",
        }
        result = self.http.put(path, headers=self.admin, json={**self.config, **links})
        self.assertEqual(result.status_code, 200)
        config = self.http.get(
            "/collect/" + result.json()["id"], headers=self.origin
        ).json()
        self.assertEqual({key: config[key] for key in links}, links)
        self.assertEqual(config["alert_info_color"], "#182641")
        self.assertEqual(config["alert_color"], "#a12626")

    def test_registration(self):
        data = {
            "email": secrets.token_hex(10) + "@example.org",
            "password": secrets.token_urlsafe(),
        }
        self.assertEqual(
            self.http.post(
                "/api/register",
                json={**data, "registration_key": os.environ["REGISTRATION_KEY"]},
            ).status_code,
            403,
        )
        code = self.http.post(
            "/api/team/" + self.key,
            headers=self.admin,
            json={"email": data["email"], "role": "viewer"},
        ).json()["code"]
        pending = "/api/team/" + self.key + "/invite"
        role = {"email": data["email"], "role": "admin"}
        self.assertEqual(
            self.http.put(pending, headers=self.viewer, json=role).status_code, 403
        )
        self.assertEqual(
            self.http.put(pending, headers=self.admin, json=role).status_code, 200
        )
        data["invitation"] = code
        self.assertEqual(
            self.http.post(
                "/api/register", json={**data, "email": "wrong@example.org"}
            ).status_code,
            400,
        )
        user = self.http.post("/api/register", json=data).json()
        self.assertEqual(user["site"], self.key)
        self.assertEqual(self.http.post("/api/register", json=data).status_code, 400)
        headers = {"Authorization": "Bearer " + user["token"]}
        self.assertEqual(
            self.http.get("/api/sites", headers=headers).json()[self.key]["role"],
            "admin",
        )
        self.assertEqual(
            self.http.put(pending, headers=self.admin, json=role).status_code, 409
        )
        self.assertEqual(
            self.http.post(
                "/api/join", headers=headers, json={"code": code}
            ).status_code,
            400,
        )
        self.assertEqual(
            self.http.put(
                "/api/sites/new", headers=headers, json=self.config
            ).status_code,
            403,
        )
        self.assertEqual(self.http.get("/api/registration").json(), {"setup": False})
        self.assertEqual(
            self.http.put(
                "/api/registration",
                headers=self.admin,
                json={"public_registration": True},
            ).status_code,
            405,
        )
        self.assertEqual(
            self.http.post(
                "/api/register",
                json={
                    "email": "closed@example.org",
                    "password": secrets.token_urlsafe(),
                },
            ).status_code,
            403,
        )
        self.assertEqual(
            self.http.post(
                "/api/session",
                json={"email": "wrong@example.org", "password": data["password"]},
            ).status_code,
            401,
        )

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

    def test_missing_page(self):
        browser = {"Accept": "text/html"}
        page = self.http.get("/missing/nested/page", headers=browser)
        self.assertEqual(page.status_code, 404)
        self.assertIn("<h1>Page not found</h1>", page.text)
        for path, headers in [
            ("/api/unknown", {**self.admin, **browser}),
            ("/missing.js", {}),
        ]:
            response = self.http.get(path, headers=headers)
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json()["detail"], "Not Found")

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
        self.assertEqual(
            self.http.post(
                "/collect/" + key,
                headers=self.origin,
                json={"kind": "view", "path": "/"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.http.post(
                "/collect/" + key,
                headers=self.origin,
                json={"kind": "feedback_widget", "target": "Opened", "path": "/"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.http.post(
                "/collect/" + key,
                headers=self.origin,
                json={"kind": "feedback", "message": "Useful page", "path": "/"},
            ).status_code,
            202,
        )
        result = self.http.post(
            "/collect/" + key,
            headers=self.origin,
            json=[
                {**event, "consented": True},
                {"kind": "view", "path": "/", "consented": True},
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
            {"Allowed": 1},
        )
        self.assertEqual(report["feedback"][0]["message"], "Useful page")

    def test_mcp_oauth(self):
        second_config = {**self.config, "name": "Second MCP website"}
        second = self.http.put(
            "/api/sites/new", headers=self.admin, json=second_config,
        ).json()["id"]
        unapproved = self.http.put(
            "/api/sites/new", headers=self.admin, json=self.config,
        ).json()["id"]
        metadata = self.http.get("/.well-known/oauth-protected-resource/bridge/mcp").json()
        resource = metadata["resource"]
        self.assertIn("analytics:read", metadata["scopes_supported"])
        challenge = self.http.post("/bridge/mcp").headers["WWW-Authenticate"]
        self.assertIn("/.well-known/oauth-protected-resource/bridge/mcp", challenge)
        discovery = self.http.get("/.well-known/oauth-authorization-server").json()
        self.assertEqual(discovery["token_endpoint_auth_methods_supported"], ["none"])
        redirect_uri = "http://127.0.0.1:44000/callback"
        registration = {"redirect_uris": [redirect_uri], "token_endpoint_auth_method": "none"}
        rejected = self.http.post("/register", json={
            **registration, "redirect_uris": ["https://example.org/callback"]
        })
        self.assertEqual(rejected.status_code, 400)
        registered = self.http.post("/register", json=registration)
        self.assertEqual(registered.status_code, 201, registered.text)
        client = registered.json()["client_id"]
        verifier = secrets.token_urlsafe(40)
        proof = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        authorize = self.http.get("/authorize", params={
            "client_id": client, "redirect_uri": redirect_uri, "response_type": "code",
            "code_challenge": proof, "code_challenge_method": "S256",
            "resource": resource, "scope": "analytics:read", "state": "test-state",
        })
        self.assertEqual(authorize.status_code, 302, authorize.text)
        request_id = urlsplit(authorize.headers["Location"]).fragment
        consent = "/api/mcp/consent"
        self.assertEqual(self.http.get(consent, params={"request_id": request_id}).status_code, 401)
        options = self.http.get(consent, params={"request_id": request_id}, headers=self.viewer)
        viewer_sites = [item["id"] for item in options.json()["sites"]]
        self.assertNotIn(self.key, viewer_sites)
        self.assertTrue(viewer_sites)
        self.assertEqual(self.http.post(consent, headers=self.viewer, json={
            "request_id": request_id, "sites": [viewer_sites[0], self.key],
        }).status_code, 403)
        self.assertEqual(self.http.post(consent, headers=self.admin, json={
            "request_id": request_id, "sites": [],
        }).status_code, 403)
        self.assertEqual(self.http.post(consent, headers=self.admin, json={
            "request_id": request_id, "sites": [self.key, "0"*20],
        }).status_code, 403)
        decision = self.http.post(consent, headers=self.admin, json={
            "request_id": request_id, "sites": [second, self.key, second],
        })
        callback = parse_qs(urlsplit(decision.json()["redirect"]).query)
        self.assertEqual(callback["state"], ["test-state"])
        exchange = {
            "client_id": client, "grant_type": "authorization_code",
            "code": callback["code"][0], "redirect_uri": redirect_uri, "code_verifier": verifier,
        }
        self.assertEqual(self.http.post("/token", data={**exchange, "code_verifier": "z"*43}).status_code, 400)
        self.assertEqual(
            self.http.post("/token", data={**exchange, "resource": "https://other.example.org/mcp"}).json()["error"],
            "invalid_target",
        )
        issued = self.http.post("/token", data={**exchange, "resource": resource})
        self.assertEqual(issued.status_code, 200, issued.text)
        self.assertEqual(self.http.post("/token", data=exchange).status_code, 400)

        def tool(token, name="websites", **args):
            return self.http.post("/bridge/mcp", headers={
                "Authorization": "Bearer " + token, "Accept": "application/json, text/event-stream",
            }, json={
                "jsonrpc": "2.0", "method": "tools/call", "id": 1,
                "params": {"name": name, "arguments": args},
            })

        tokens = issued.json()
        first = tool(tokens["access_token"])
        self.assertEqual(first.status_code, 200, first.text)
        result = first.json()["result"]
        self.assertFalse(result["isError"], result)
        sites = result.get("structuredContent") or json.loads(result["content"][0]["text"])
        self.assertEqual(sites, {self.key: self.config["name"], second: second_config["name"]})
        for site in sites:
            self.assertFalse(tool(tokens["access_token"], "analytics", site=site).json()["result"]["isError"])
        self.assertTrue(tool(tokens["access_token"], "analytics", site=unapproved).json()["result"]["isError"])

        second_path = "/api/mcp/connections/" + second
        second_grants = self.http.get(second_path, headers=self.admin).json()["connections"]
        self.assertEqual(len(second_grants), 1)
        self.assertEqual(self.http.delete(
            second_path + "/" + str(second_grants[0]["id"]), headers=self.admin,
        ).status_code, 204)
        self.assertEqual(self.http.get(second_path, headers=self.admin).json()["connections"], [])
        remaining = tool(tokens["access_token"]).json()["result"]
        self.assertEqual(
            remaining.get("structuredContent") or json.loads(remaining["content"][0]["text"]),
            {self.key: self.config["name"]},
        )
        self.assertTrue(tool(tokens["access_token"], "traffic_history", site=second).json()["result"]["isError"])
        refresh = {"client_id": client, "grant_type": "refresh_token", "refresh_token": tokens["refresh_token"]}
        rotated = self.http.post("/token", data=refresh)
        self.assertEqual(rotated.status_code, 200, rotated.text)
        self.assertEqual(tool(tokens["access_token"]).status_code, 401)
        latest = rotated.json()["access_token"]
        self.assertEqual(tool(latest).status_code, 200)
        self.assertTrue(tool(latest, "analytics", site=second).json()["result"]["isError"])
        grants_path = "/api/mcp/connections/" + self.key
        grants = self.http.get(grants_path, headers=self.admin).json()["connections"]
        self.assertEqual(len(grants), 1)
        self.assertEqual(grants[0]["id"], second_grants[0]["id"])
        self.assertEqual(self.http.delete(grants_path + "/" + str(grants[0]["id"]), headers=self.viewer).status_code, 403)
        self.assertEqual(self.http.post("/token", data=refresh).status_code, 400)
        self.assertEqual(tool(latest).status_code, 401)
        self.assertEqual(self.http.get(grants_path, headers=self.admin).json()["connections"], [])

    def test_retention(self):
        from app import retention, store

        limited = self.http.put("/api/sites/new", headers=self.admin, json={
            **self.config, "retention_days": 15,
        }).json()["id"]
        unlimited = self.http.put("/api/sites/new", headers=self.admin, json={
            **self.config, "retention_days": 0,
        }).json()["id"]

        async def check():
            try:
                for site in (limited, unlimited):
                    await store.sql(
                        """INSERT INTO events (site,ts,kind) SELECT {site:String}, now()-86400*age, kind
                           FROM (SELECT arrayJoin([1,120]) AS age, arrayJoin(['view','link']) AS kind)""",
                        param_site=site,
                    )
                await retention.prune({limited: {"retention_days": 15}, unlimited: {"retention_days": 0}})
                for table in retention.tables:
                    result = await store.sql(
                        f"SELECT site,count() FROM {table} WHERE site IN ({{a:String}},{{b:String}}) GROUP BY site",
                        param_a=limited, param_b=unlimited,
                    )
                    counts = dict(line.split("\t") for line in result.text.splitlines())
                    self.assertEqual(int(counts[unlimited]), 2 * int(counts[limited]), table)
            finally:
                await store.close()

        asyncio.run(check())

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
