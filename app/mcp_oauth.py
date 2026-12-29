"""SiteKraken OAuth grants backed by existing accounts and site membership."""

import json
import re
import secrets
from time import time

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse
from mcp.server.auth.handlers.token import TokenHandler
from mcp.server.auth.middleware.client_auth import ClientAuthenticator
from mcp.server.auth.provider import (
    AccessToken,
    AuthorizationCode,
    AuthorizationParams,
    AuthorizeError,
    RefreshToken,
    RegistrationError,
    TokenError,
    construct_redirect_uri,
)
from mcp.server.auth.routes import (
    build_metadata,
    create_auth_routes,
    create_protected_resource_routes,
)
from mcp.server.auth.settings import ClientRegistrationOptions, RevocationOptions
from mcp.shared.auth import InvalidRedirectUriError, OAuthClientInformationFull, OAuthToken
from pydantic import AnyHttpUrl, BaseModel, Field
from starlette.responses import JSONResponse

from . import auth, mcp_endpoint as endpoint, store
from .limits import source, throttle

router = APIRouter()
access_seconds = 900
consent_headers = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
}
eligible_sites = """
    SELECT s.id, s.config->>'name' AS name
    FROM members m JOIN sites s ON s.id=m.site
    WHERE m.account=$1 AND s.config->>'mcp'='true'
"""
active_grant = """
    SELECT g.* FROM mcp_grants g JOIN sites s ON s.id=g.site
    WHERE g.audience=$2 AND g.refresh_until>now() AND s.config->>'mcp'='true'
"""


def redis_key(kind, value):
    return f"mcp:{kind}:" + auth.digest(value)


class LoopbackClient(OAuthClientInformationFull):
    def validate_redirect_uri(self, redirect_uri):
        try:
            return super().validate_redirect_uri(redirect_uri)
        except InvalidRedirectUriError:
            # Native clients can bind to a new loopback port for each authorization.
            # The SDK still verifies the exact redirect URI in the code exchange.
            if redirect_uri and not redirect_uri.username and not redirect_uri.password:
                for registered in self.redirect_uris or []:
                    if (
                        redirect_uri.scheme == registered.scheme
                        and redirect_uri.host == registered.host
                        and redirect_uri.path == registered.path
                        and redirect_uri.query == registered.query
                        and not redirect_uri.fragment
                    ):
                        return redirect_uri
            raise


class Code(AuthorizationCode):
    account: int
    site: str


class Provider:
    async def register_client(self, client):
        redirects = client.redirect_uris or []
        if not 1 <= len(redirects) <= 5 or any(
            uri.scheme != "http" or uri.host not in {"127.0.0.1", "localhost", "[::1]"}
            or uri.username or uri.password or uri.fragment or len(str(uri)) > 512
            for uri in redirects
        ):
            raise RegistrationError("invalid_redirect_uri", "Register an HTTP loopback callback.")
        if client.token_endpoint_auth_method != "none":
            raise RegistrationError("invalid_client_metadata", "Register a public client with PKCE.")
        client.client_name = (client.client_name or "MCP client")[:80]
        saved = client.model_dump_json(include={
            "client_id", "client_name", "redirect_uris", "token_endpoint_auth_method",
            "grant_types", "response_types", "scope",
        })
        async with store.pool.acquire() as db, db.transaction():
            await db.execute("DELETE FROM mcp_clients WHERE expires<=now()")
            await db.execute(
                "INSERT INTO mcp_clients(id, config) VALUES($1,$2)", client.client_id, saved
            )

    async def get_client(self, client_id):
        if not re.fullmatch(r"[0-9a-f-]{36}", client_id):
            return None
        raw = await store.pool.fetchval(
            "SELECT config FROM mcp_clients WHERE id=$1 AND expires>now()", client_id
        )
        return LoopbackClient.model_validate_json(raw) if raw else None

    async def authorize(self, client, params):
        if params.resource not in (None, endpoint.resource):
            raise AuthorizeError("invalid_request", "Use this server’s MCP resource URL.")
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", params.code_challenge):
            raise AuthorizeError("invalid_request", "A valid S256 PKCE challenge is required.")
        key = secrets.token_urlsafe(32)
        await store.state.set(
            redis_key("consent", key),
            json.dumps({"client_id": client.client_id, "params": params.model_dump(mode="json")}),
            ex=600,
        )
        return endpoint.origin + "/mcp-consent#" + key

    async def load_authorization_code(self, client, authorization_code):
        raw = await store.state.get(redis_key("code", authorization_code))
        if raw:
            code = Code.model_validate_json(raw)
            if code.client_id == client.client_id:
                return code

    async def exchange_authorization_code(self, client, authorization_code):
        if not await store.state.getdel(redis_key("code", authorization_code.code)):
            raise TokenError("invalid_grant", "This authorization code has already been used.")
        code = authorization_code
        tokens = self.tokens()
        async with store.pool.acquire() as db, db.transaction():
            result = await db.fetchval(
                """INSERT INTO mcp_grants(client,site,account,audience,access_digest,refresh_digest)
                   SELECT $1,s.id,m.account,$4,$5,$6 FROM members m JOIN sites s ON s.id=m.site
                   WHERE m.site=$2 AND m.account=$3 AND s.config->>'mcp'='true'
                   ON CONFLICT(client,site,account) DO UPDATE SET
                       audience=excluded.audience,access_digest=excluded.access_digest,
                       refresh_digest=excluded.refresh_digest,access_until=excluded.access_until,
                       refresh_until=excluded.refresh_until,created=now()
                   RETURNING id""",
                client.client_id, code.site, code.account, endpoint.resource,
                auth.digest(tokens.access_token), auth.digest(tokens.refresh_token),
            )
            if result:
                await db.execute("DELETE FROM mcp_used_refresh WHERE grant_id=$1", result)
        if not result:
            raise TokenError("invalid_grant", "The selected site is no longer available.")
        return tokens

    async def load_refresh_token(self, client, refresh_token):
        row = await store.pool.fetchrow(
            active_grant + """ AND g.client=$3 AND
                 (g.refresh_digest=$1 OR EXISTS(
                     SELECT FROM mcp_used_refresh u WHERE u.digest=$1 AND u.grant_id=g.id
                 ))""",
            auth.digest(refresh_token), endpoint.resource, client.client_id,
        )
        if row:
            return RefreshToken(
                token=refresh_token, client_id=row["client"], resource=row["audience"],
                scopes=[endpoint.scope], expires_at=int(row["refresh_until"].timestamp()),
            )

    async def exchange_refresh_token(self, client, refresh_token, scopes):
        tokens = self.tokens()
        digest = auth.digest(refresh_token.token)
        async with store.pool.acquire() as db, db.transaction():
            result = await db.fetchval(
                """UPDATE mcp_grants g SET access_digest=$4,refresh_digest=$5,
                          access_until=now()+interval '15 minutes'
                   WHERE g.refresh_digest=$1 AND g.audience=$2 AND g.client=$3
                     AND g.refresh_until>now()
                     AND EXISTS(SELECT FROM sites WHERE id=g.site AND config->>'mcp'='true')
                   RETURNING g.id""",
                digest, endpoint.resource, client.client_id,
                auth.digest(tokens.access_token), auth.digest(tokens.refresh_token),
            )
            if result:
                await db.execute("INSERT INTO mcp_used_refresh VALUES($1,$2)", digest, result)
            else:
                await db.execute(
                    """DELETE FROM mcp_grants WHERE audience=$2 AND client=$3 AND
                       id=(SELECT grant_id FROM mcp_used_refresh WHERE digest=$1)""",
                    digest, endpoint.resource, client.client_id,
                )
        if not result:
            raise TokenError("invalid_grant", "This refresh token has expired or already been used.")
        return tokens

    @staticmethod
    def tokens():
        return OAuthToken(
            access_token=secrets.token_urlsafe(32), refresh_token=secrets.token_urlsafe(32),
            scope=endpoint.scope, expires_in=access_seconds,
        )

    async def load_access_token(self, token):
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            return None
        row = await store.pool.fetchrow(
            active_grant + " AND g.access_digest=$1 AND g.access_until>now()",
            auth.digest(token), endpoint.resource,
        )
        if row:
            return AccessToken(
                token=token, client_id=row["client"], resource=row["audience"],
                scopes=[endpoint.scope], claims={"site": row["site"]},
                expires_at=int(row["access_until"].timestamp()),
            )

    async def revoke_token(self, token):
        field = "access_digest" if isinstance(token, AccessToken) else "refresh_digest"
        used_refresh = (
            " OR id=(SELECT grant_id FROM mcp_used_refresh WHERE digest=$1)"
            if isinstance(token, RefreshToken) else ""
        )
        await store.pool.execute(
            f"DELETE FROM mcp_grants WHERE client=$2 AND ({field}=$1{used_refresh})",
            auth.digest(token.token), token.client_id,
        )


provider = Provider()
registration = ClientRegistrationOptions(
    enabled=True, valid_scopes=[endpoint.scope], default_scopes=[endpoint.scope],
)
revocation = RevocationOptions(enabled=True)
issuer = AnyHttpUrl(endpoint.origin)
oauth_routes = create_auth_routes(
    provider, issuer, client_registration_options=registration, revocation_options=revocation,
)
router.routes.extend(
    route for route in oauth_routes
    if route.path not in {"/.well-known/oauth-authorization-server", "/token"}
)
token_handler = TokenHandler(provider, ClientAuthenticator(provider))
router.routes.extend(create_protected_resource_routes(
    AnyHttpUrl(endpoint.resource), [issuer], scopes_supported=[endpoint.scope],
))


@router.get("/.well-known/oauth-authorization-server")
async def metadata():
    info = build_metadata(issuer, None, registration, revocation).model_dump(mode="json", exclude_none=True)
    info["token_endpoint_auth_methods_supported"] = ["none"]
    info["revocation_endpoint_auth_methods_supported"] = ["none"]
    return JSONResponse(info)


@router.post("/token")
async def exchange(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/x-www-form-urlencoded":
        return Response(status_code=415)
    form = await request.form()
    if any(value != endpoint.resource for value in form.getlist("resource")):
        return JSONResponse(
            {"error": "invalid_target", "error_description": "Use this server’s MCP resource URL."},
            status_code=400, headers={"Cache-Control": "no-store", "Pragma": "no-cache"},
        )
    return await token_handler.handle(request)


async def rate_limit(request):
    path = request.url.path
    if path not in {"/register", "/authorize", "/token", "/revoke", "/api/mcp/consent"}:
        return None
    maximum = 8 if path == "/register" else 40
    limited = await throttle(("mcp-oauth", path, source(request)), maximum)
    if not limited and path == "/register":
        limited = await throttle(("mcp-register",), 300, 3600)
    return limited


@router.get("/mcp-consent")
async def consent_page():
    return FileResponse("app/static/mcp-consent.html", headers=consent_headers)


class Consent(BaseModel):
    request_id: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    site: str | None = Field(default=None, max_length=20)
    deny: bool = False


async def consent_request(request_id):
    raw = await store.state.get(redis_key("consent", request_id))
    if not raw:
        raise HTTPException(410, "This connection request expired. Start again from Codex.")
    data = json.loads(raw)
    client = await provider.get_client(data["client_id"])
    if not client:
        raise HTTPException(410, "This client registration expired. Reconnect from Codex.")
    return client, AuthorizationParams.model_validate(data["params"])


@router.get("/api/mcp/consent")
async def consent_details(request: Request, request_id: str):
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", request_id):
        raise HTTPException(400)
    client, _ = await consent_request(request_id)
    sites = await store.pool.fetch(eligible_sites + " ORDER BY name, s.id", request.state.uid)
    return JSONResponse(
        {"client": client.client_name, "sites": [dict(site) for site in sites]},
        headers=consent_headers,
    )


@router.post("/api/mcp/consent")
async def consent_decision(request: Request, data: Consent):
    client, params = await consent_request(data.request_id)
    uid = request.state.uid
    if not data.deny and not await store.pool.fetchval(eligible_sites + " AND s.id=$2", uid, data.site):
        raise HTTPException(403, "Choose a site that has MCP enabled and that you can access.")
    if not await store.state.getdel(redis_key("consent", data.request_id)):
        raise HTTPException(410, "This connection request has already been completed.")
    callback = str(params.redirect_uri)
    if data.deny:
        location = construct_redirect_uri(callback, error="access_denied", state=params.state)
    else:
        code = Code(
            code=secrets.token_urlsafe(32), client_id=client.client_id, account=uid,
            site=data.site, expires_at=time()+120, scopes=[endpoint.scope],
            redirect_uri=params.redirect_uri, code_challenge=params.code_challenge,
            redirect_uri_provided_explicitly=params.redirect_uri_provided_explicitly,
            resource=endpoint.resource,
        )
        await store.state.set(redis_key("code", code.code), code.model_dump_json(), ex=120)
        location = construct_redirect_uri(callback, code=code.code, state=params.state)
    return JSONResponse({"redirect": location}, headers=consent_headers)


@router.get("/api/mcp/connections/{site}")
async def connections(request: Request, site: str):
    role = await auth.access(request, site)
    rows = await store.pool.fetch(
        """SELECT g.id, c.config->>'client_name' AS client, a.email, g.created
           FROM mcp_grants g JOIN mcp_clients c ON c.id=g.client JOIN accounts a ON a.id=g.account
           WHERE g.site=$1 AND g.refresh_until>now() AND g.audience=$4
             AND (g.account=$2 OR $3) ORDER BY g.created DESC""",
        site, request.state.uid, role == "admin", endpoint.resource,
    )
    return {"url": endpoint.resource, "connections": [dict(row) for row in rows]}


@router.delete("/api/mcp/connections/{site}/{connection}", status_code=204)
async def disconnect(request: Request, site: str, connection: int):
    role = await auth.access(request, site)
    await store.pool.execute(
        "DELETE FROM mcp_grants WHERE site=$1 AND id=$2 AND (account=$3 OR $4)",
        site, connection, request.state.uid, role == "admin",
    )
    return Response(status_code=204)


@router.get("/internal/mcp-access")
async def gateway_access(request: Request):
    endpoint.check_gateway(request)
    if not await provider.load_access_token(request.headers.get("x-mcp-token", "")):
        raise HTTPException(401)
    return Response(status_code=204)
