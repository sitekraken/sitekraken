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

    def test_audit_log(self):
        email = "audit-" + secrets.token_hex(5) + "@example.org"
        password = secrets.token_urlsafe()
        configuration = {**self.config, "name": "Audit fixture"}
        site = self.http.put("/api/sites/new", headers=self.admin, json=configuration).raise_for_status().json()["id"]
        team = "/api/team/" + site
        code = self.http.post(team, headers=self.admin, json={
            "email": email, "role": "viewer",
        }).raise_for_status().json()["code"]
        member_token = self.http.post("/api/register", json={
            "email": email, "password": password, "invitation": code,
        }).raise_for_status().json()["token"]
        viewer = {"Authorization": "Bearer " + member_token}
        route = "/api/audit"
        query = {"site": site}
        self.assertEqual(self.http.get(route, params=query).status_code, 401)
        self.assertEqual(self.http.get(route, params=query, headers=viewer).status_code, 403)
        self.assertEqual(self.http.get(route, headers=viewer).status_code, 403)
        member_id = next(
            m["id"] for m in self.http.get(team, headers=self.admin).json()["members"] if m["email"] == email
        )
        self.http.put(team + "/" + str(member_id), headers=self.admin, json={"role": "admin"}).raise_for_status()
        self.assertEqual(self.http.get(route, params=query, headers=viewer).status_code, 200)
        self.assertEqual(self.http.get(route, params={"site": self.key}, headers=viewer).status_code, 403)
        scoped = self.http.get(route, headers=viewer).raise_for_status().json()["events"]
        self.assertEqual({event["site"] for event in scoped}, {site})
        self.assertTrue(all(event["site_name"] == configuration["name"] for event in scoped))

        name = "Updated audit fixture"
        update = {**configuration, "name": name}
        for _ in range(2):
            self.http.put("/api/sites/" + site, headers=self.admin, json=update).raise_for_status()
        entries = self.http.get(route, params=query, headers=self.admin).raise_for_status().json()["events"]
        self.assertEqual([event["action"] for event in entries], [
            "site.updated", "team.role_changed", "team.joined", "team.invited", "site.created",
        ])
        self.assertEqual(entries[0]["details"], {"fields": ["name"]})
        self.assertEqual(entries[1]["details"], {"previous_role": "viewer", "role": "admin"})
        self.assertEqual(entries[1]["target"], email)
        self.assertNotIn(name, str(entries[0]["details"]))
        self.assertNotIn(code, str(entries))
        older = self.http.get(route, params={**query, "before": entries[0]["id"]}, headers=self.admin).json()
        self.assertEqual(older["events"], entries[1:])

        self.assertEqual(self.http.post("/api/session", json={
            "email": email, "password": secrets.token_urlsafe(),
        }).status_code, 401)
        signed_in = self.http.post("/api/session", json={
            "email": email, "password": password,
        }).raise_for_status().json()["token"]
        self.http.delete("/api/session", headers={"Authorization": "Bearer " + signed_in}).raise_for_status()
        timeline = self.http.get(route, headers=self.admin).raise_for_status().json()["events"]
        self.assertEqual([event["action"] for event in timeline[:4]], [
            "account.signed_out", "account.signed_in", "account.sign_in_failed",
            "site.updated",
        ])
        self.assertEqual(timeline[1]["actor"], email)
        self.assertIsNone(timeline[2]["actor"])
        self.assertEqual(timeline[2]["target"], email)
        self.assertEqual(timeline[3]["site_name"], name)
        self.assertIn(self.key, {event["site"] for event in timeline})
        self.assertNotIn(password, str(timeline))
        self.assertNotIn(signed_in, str(timeline))

        another = self.http.post("/api/team/" + self.key, headers=self.admin, json={
            "email": email, "role": "admin",
        }).raise_for_status().json()["code"]
        self.http.post("/api/join", headers=viewer, json={"code": another}).raise_for_status()
        combined = self.http.get(route, headers=viewer).raise_for_status().json()["events"]
        self.assertEqual({event["site"] for event in combined}, {site, self.key})

    def test_widget_brand_links_and_alert_defaults(self):
        path = "/api/sites/new"
        defaults = self.http.put(path, headers=self.admin, json=self.config).raise_for_status().json()
        collect = "/collect/" + defaults["id"]
        initial = self.http.get(collect, headers=self.origin).raise_for_status().json()
        self.assertEqual(initial["brand_url"], "https://sitekraken.com")
        self.assertEqual(initial["accessibility_brand_url"], "https://sitekraken.com")
        self.http.put("/api/sites/" + defaults["id"], headers=self.admin, json={
            **self.config, "brand_url": "", "accessibility_brand": "Example",
        }).raise_for_status()
        customized = self.http.get(collect, headers=self.origin).raise_for_status().json()
        self.assertEqual(customized["brand_url"], "")
        self.assertEqual(customized["accessibility_brand_url"], "")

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

    def test_feedback_rating_range(self):
        route = "/api/sites/new"
        for minimum, maximum in ((4, 5), (0, 5), (1, 11)):
            config = {**self.config, "rating_min": minimum, "rating_scale": maximum}
            self.assertEqual(
                self.http.put(route, headers=self.admin, json=config).status_code, 422
            )
        config = {**self.config, "rating_min": 3, "rating_scale": 10, "rating_style": "stars"}
        site = self.http.put(route, headers=self.admin, json=config).raise_for_status().json()["id"]
        collect = "/collect/" + site
        settings = self.http.get(collect, headers=self.origin).raise_for_status().json()
        self.assertEqual((settings["rating_min"], settings["rating_scale"], settings["rating_style"]), (3, 10, "stars"))
        feedback = {"kind": "feedback", "path": "/", "message": "Rated", "rating_min": 3, "rating_scale": 10}
        for changes, status in (({"rating": 2}, 400), ({"rating": 5, "rating_min": 1}, 409), ({"rating": 7}, 202)):
            self.assertEqual(
                self.http.post(collect, headers=self.origin, json={**feedback, **changes}).status_code,
                status,
            )
        self.http.put("/api/sites/" + site, headers=self.admin, json=self.config).raise_for_status()
        self.http.post(
            collect, headers=self.origin, json={**feedback, "message": "Unrated"}
        ).raise_for_status()
        for days in range(1, 21):
            report = self.http.get(
                "/api/report/" + site, headers=self.admin, params={"days": days}
            ).raise_for_status().json()
            if len(report["feedback"]) == 2:
                break
            time.sleep(0.5)
        self.assertEqual(
            {row["message"]: (row["rating"], row["rating_min"], row["rating_scale"]) for row in report["feedback"]},
            {"Rated": (7, 3, 10), "Unrated": (0, 1, 5)},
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

    def test_mcp_hosted_oauth(self):
        resource = self.http.get("/.well-known/oauth-protected-resource/bridge/mcp").json()["resource"]
        callback = "https://chatgpt.com/connector/oauth/sitekraken-test"
        client = self.http.post("/register", json={"redirect_uris": [callback]})
        self.assertEqual(client.status_code, 201, client.text)
        credentials = client.json()
        self.assertEqual(credentials["token_endpoint_auth_method"], "client_secret_post")
        stable = self.http.post("/register", json={
            "redirect_uris": ["https://chatgpt.com/connector_platform_oauth_redirect"],
            "token_endpoint_auth_method": "none",
        })
        self.assertEqual(stable.status_code, 201, stable.text)
        for bad in (
            "https://chatgpt.com.example.org/connector/oauth/sitekraken-test",
            "https://chatgpt.com:8443/connector/oauth/sitekraken-test",
            callback + "?next=https://example.org",
        ):
            with self.subTest(callback=bad):
                self.assertEqual(self.http.post("/register", json={"redirect_uris": [bad]}).status_code, 400)
        verifier = secrets.token_urlsafe(40)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        authorize = {
            "client_id": credentials["client_id"], "response_type": "code",
            "redirect_uri": callback, "code_challenge": challenge, "code_challenge_method": "S256",
            "resource": resource, "scope": "analytics:read", "state": "hosted-state",
        }
        denied = self.http.get("/authorize", params={
            **authorize, "redirect_uri": "https://chatgpt.com/connector/oauth/other-client",
        })
        self.assertEqual(denied.status_code, 400)
        response = self.http.get("/authorize", params=authorize)
        self.assertEqual(response.status_code, 302, response.text)
        decision = self.http.post("/api/mcp/consent", headers=self.admin, json={
            "request_id": urlsplit(response.headers["Location"]).fragment, "site": self.key,
        })
        returned = urlsplit(decision.json()["redirect"])
        self.assertEqual(returned.geturl().split("?")[0], callback)
        query = parse_qs(returned.query)
        self.assertEqual(query["state"], ["hosted-state"])
        exchange = {
            "grant_type": "authorization_code", "code": query["code"][0],
            "client_id": credentials["client_id"], "code_verifier": verifier,
            "resource": resource, "redirect_uri": callback,
        }
        self.assertEqual(self.http.post("/token", data=exchange).status_code, 401)
        issued = self.http.post("/token", data={**exchange, "client_secret": credentials["client_secret"]})
        self.assertEqual(issued.status_code, 200, issued.text)
        revoked = self.http.post("/revoke", data={
            "client_id": credentials["client_id"], "client_secret": credentials["client_secret"],
            "token": issued.json()["access_token"],
        })
        self.assertEqual(revoked.status_code, 200, revoked.text)

    def call_mcp(self, token, name="websites", **arguments):
        for _ in range(10):
            response = self.http.post("/bridge/mcp", headers={
                "Authorization": "Bearer " + token, "Accept": "application/json, text/event-stream",
            }, json={
                "jsonrpc": "2.0", "method": "tools/call", "id": 1,
                "params": {"name": name, "arguments": arguments},
            })
            if response.status_code != 429:
                return response
            time.sleep(0.2)
        return response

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
        self.assertEqual(discovery["token_endpoint_auth_methods_supported"], ["none", "client_secret_post"])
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

        tool = self.call_mcp

        tokens = issued.json()
        first = tool(tokens["access_token"])
        self.assertEqual(first.status_code, 200, first.text)
        result = first.json()["result"]
        self.assertFalse(result["isError"], result)
        sites = result.get("structuredContent") or json.loads(result["content"][0]["text"])
        self.assertEqual(sites, {self.key: self.config["name"], second: second_config["name"]})
        for site in sites:
            result = tool(tokens["access_token"], "analytics", site=site).json()["result"]
            self.assertFalse(result["isError"], result)
            payload = result.get("structuredContent") or json.loads(result["content"][0]["text"])
            self.assertIn("total", payload)
            self.assertNotIn("feedback", payload)
            self.assertNotIn("journeys", payload)
        self.assertFalse(tool(tokens["access_token"], "traffic_history", site=self.key).json()["result"]["isError"])
        for name in (
            "analytics", "click_events", "consent_stats", "accessibility_stats",
            "feedback_stats", "journey_stats", "live_visitors",
        ):
            with self.subTest(tool=name):
                denied = tool(tokens["access_token"], name, site=unapproved).json()["result"]
                self.assertTrue(denied["isError"], denied)
                self.assertIn("does not have access", denied["content"][0]["text"])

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
        audit = self.http.get("/api/audit", params={"site": second}, headers=self.admin).json()
        self.assertEqual([event["action"] for event in audit["events"][:2]], ["mcp.revoked", "mcp.approved"])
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
        for token in ("unused-retired-token", secrets.token_urlsafe(32)):
            denied = self.http.post(path, headers={"Authorization": "Bearer " + token})
            self.assertEqual(denied.status_code, 401)
            self.assertIn("oauth-protected-resource", denied.headers["WWW-Authenticate"])
        backend = {"Authorization": "Bearer " + os.environ["MCP_BACKEND_SECRET"]}
        for path in ("/internal/reports", "/internal/mcp-access"):
            response = self.http.get("http://127.0.0.1:8000" + path, headers=backend)
            self.assertEqual(response.status_code, 401, response.text)

    def mcp_access_token(self, site):
        redirect_uri = "http://127.0.0.1:44000/callback"
        client = self.http.post("/register", json={
            "redirect_uris": [redirect_uri], "token_endpoint_auth_method": "none",
        }).raise_for_status().json()["client_id"]
        verifier = secrets.token_urlsafe(40)
        proof = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        authorize = self.http.get("/authorize", params={
            "client_id": client, "redirect_uri": redirect_uri, "response_type": "code",
            "code_challenge": proof, "code_challenge_method": "S256",
        })
        self.assertEqual(authorize.status_code, 302, authorize.text)
        decision = self.http.post("/api/mcp/consent", headers=self.admin, json={
            "request_id": urlsplit(authorize.headers["Location"]).fragment, "sites": [site],
        }).raise_for_status()
        code = parse_qs(urlsplit(decision.json()["redirect"]).query)["code"][0]
        tokens = self.http.post("/token", data={
            "client_id": client, "grant_type": "authorization_code", "code": code,
            "redirect_uri": redirect_uri, "code_verifier": verifier,
        }).raise_for_status().json()
        return tokens["access_token"]

    def test_mcp_aggregate_stats(self):
        site = self.http.put("/api/sites/new", headers=self.admin, json={
            **self.config, "banner": True, "accessibility": True, "journeys": True,
        }).raise_for_status().json()["id"]
        path = "/collect/" + site

        def event(kind, **values):
            return {"kind": kind, "path": "/pricing", "consented": True, **values}

        journey = "a" * 32
        control = {"target": "Start trial", "destination": "https://example.org/start?secret=private"}
        events = [
            event("button", **control, journey=journey, seq=2),
            event("button", **control),
            event("button", target="See pricing"),
            event("link", target="See docs", destination="https://example.org/docs"),
            event("consent", target="Allowed"),
            event("accessibility", target="Opened"),
            event("enabled", target="Larger text"),
            event("feedback_widget", target="Submitted"),
            event("page", journey=journey, seq=1),
            event("page", journey=journey, seq=3, path="/started"),
        ]
        self.http.post(path, headers=self.origin, json=events).raise_for_status()
        self.http.post(path, headers=self.origin, json=event(
            "feedback", message="A private feedback message", rating=4,
        )).raise_for_status()
        self.http.post(path, headers=self.origin, json=event(
            "pulse", tab="a" * 24,
        )).raise_for_status()
        token = self.mcp_access_token(site)

        def call(name, **arguments):
            response = self.call_mcp(token, name, site=site, **arguments).raise_for_status()
            result = response.json()["result"]
            self.assertFalse(result["isError"], result)
            return result.get("structuredContent") or json.loads(result["content"][0]["text"])

        for _ in range(40):
            clicks = call("click_events", days=1, limit=1)
            feedback = call("feedback_stats", days=1)
            if clicks["totals"]["button"] == 3 and feedback["submissions"] == 1:
                break
            time.sleep(0.25)

        self.assertEqual(clicks["totals"], {"button": 3, "link": 1})
        self.assertEqual(len(clicks["rows"]), 2)
        filtered = call("click_events", kind="button", path="/pricing", label="Start trial",
                        destination="https://example.org/start", group_by="label")
        self.assertEqual(filtered["totals"], {"button": 2, "link": 0})
        self.assertEqual(filtered["rows"], [{"kind": "button", "target": "Start trial", "hits": 2}])
        daily = call("click_events", kind="button", group_by="day")
        self.assertEqual(daily["rows"][0]["hits"], 3)
        self.assertRegex(daily["rows"][0]["day"], r"^\d{4}-\d{2}-\d{2}$")
        self.assertEqual(call("click_events", label="' OR 1=1 --")["rows"], [])
        self.assertNotIn("secret=private", str(clicks))

        consent = call("consent_stats", days=1)
        self.assertTrue(consent["banner_enabled"])
        self.assertEqual(consent["approvals"], 1)
        self.assertEqual(consent["daily"][0]["approvals"], 1)
        self.assertFalse(consent["decline_tracking_enabled"])
        a11y = call("accessibility_stats", days=1)
        self.assertIn({"kind": "enabled", "label": "Larger text", "n": 1}, a11y["interactions"])
        self.assertEqual(feedback["submissions"], 1)
        self.assertEqual(feedback["ratings"], [{"rating": 4, "rating_min": 1, "rating_scale": 5, "n": 1}])
        self.assertNotIn("A private feedback message", str(feedback))
        journeys = call("journey_stats", days=1)
        self.assertEqual(journeys["sampled_page_steps"], 2)
        self.assertEqual(journeys["path_flow"]["links"], [
            {"step": 0, "source": "/pricing", "target": "/started", "count": 1},
        ])
        self.assertNotIn(journey, str(journeys))
        self.assertEqual(call("live_visitors"), {"active_tabs": 1, "window_seconds": 90})


if __name__ == "__main__":
    unittest.main()
