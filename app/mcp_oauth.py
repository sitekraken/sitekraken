"""SiteKraken OAuth grants backed by existing accounts and site membership."""

import base64
import json
import os
import re
import secrets
from time import time
from typing import Annotated

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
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

from . import audit, auth, mcp_endpoint as endpoint, store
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
active_sites = """
    FROM mcp_grant_sites gs JOIN sites s ON s.id=gs.site
    WHERE gs.grant_id=g.id AND s.config->>'mcp'='true'
"""


def redis_key(kind, value):
    return f"mcp:{kind}:" + auth.digest(value)


client_auth_methods = ("none", "client_secret_post")
loopback_hosts = {"127.0.0.1", "localhost", "[::1]"}


def is_loopback(uri):
    return uri.scheme == "http" and uri.host in loopback_hosts


def allowed_callback(uri):
    if uri.username or uri.password or uri.fragment is not None or len(str(uri)) > 512:
        return False
    if is_loopback(uri):
        return True
    return (
        uri.scheme == "https"
        and uri.host == "chatgpt.com"
        and uri.port == 443
        and uri.query is None
        and (
            uri.path == "/connector_platform_oauth_redirect"
            or re.fullmatch(r"/connector/oauth/[A-Za-z0-9_-]+", uri.path or "")
        )
    )


def client_secret_cipher():
    key = HKDF(
        algorithm=hashes.SHA256(), length=32, salt=None, info=b"sitekraken-mcp-client-secret",
    ).derive(os.environ["MCP_BACKEND_SECRET"].encode())
    return Fernet(base64.urlsafe_b64encode(key))


class OAuthClient(OAuthClientInformationFull):
    def validate_redirect_uri(self, redirect_uri):
        try:
            return super().validate_redirect_uri(redirect_uri)
        except InvalidRedirectUriError:
            # Native clients can bind to a new loopback port for each authorization.
            # The SDK still verifies the exact redirect URI in the code exchange.
            if redirect_uri and is_loopback(redirect_uri) and allowed_callback(redirect_uri):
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
    sites: list[str]


class Provider:
    async def register_client(self, client):
        redirects = client.redirect_uris or []
        if not 1 <= len(redirects) <= 5 or not all(allowed_callback(uri) for uri in redirects):
            raise RegistrationError("invalid_redirect_uri", "Register a loopback or ChatGPT OAuth callback.")
        if client.token_endpoint_auth_method not in client_auth_methods:
            raise RegistrationError("invalid_client_metadata", "Use a supported OAuth client authentication method.")
        client.client_name = (client.client_name or "MCP client")[:80]
        saved = client.model_dump(mode="json", include={
            "client_id", "client_name", "redirect_uris", "token_endpoint_auth_method",
            "grant_types", "response_types", "scope", "client_secret_expires_at",
        })
        if client.client_secret:
            saved["encrypted_secret"] = client_secret_cipher().encrypt(client.client_secret.encode()).decode()
        async with store.pool.acquire() as db, db.transaction():
            await db.execute("DELETE FROM mcp_clients WHERE expires<=now()")
            await db.execute(
                "INSERT INTO mcp_clients(id, config) VALUES($1,$2)", client.client_id, json.dumps(saved)
            )

    async def get_client(self, client_id):
        if not re.fullmatch(r"[0-9a-f-]{36}", client_id):
            return None
        raw = await store.pool.fetchval(
            "SELECT config FROM mcp_clients WHERE id=$1 AND expires>now()", client_id
        )
        if not raw:
            return None
        client = json.loads(raw)
        if encrypted := client.pop("encrypted_secret", None):
            try:
                client["client_secret"] = client_secret_cipher().decrypt(encrypted.encode()).decode()
            except InvalidToken:
                return None
        return OAuthClient.model_validate(client)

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
            data = json.loads(raw)
            if "site" in data:
                data["sites"] = [data.pop("site")]
            code = Code.model_validate(data)
            if code.client_id == client.client_id:
                return code

    async def exchange_authorization_code(self, client, authorization_code):
        if not await store.state.getdel(redis_key("code", authorization_code.code)):
            raise TokenError("invalid_grant", "This authorization code has already been used.")
        code = authorization_code
        tokens = self.tokens()
        async with store.pool.acquire() as db, db.transaction():
            # Serialize exchanges for this client so simultaneous approvals for
            # the same sites renew one grant, as they did for a single site.
            await db.fetchval("SELECT id FROM mcp_clients WHERE id=$1 FOR UPDATE", client.client_id)
            selected = await db.fetch(
                eligible_sites + " AND s.id=ANY($2::text[]) ORDER BY s.id FOR SHARE OF s, m",
                code.account, code.sites,
            )
            if not selected or len(selected) != len(code.sites):
                raise TokenError("invalid_grant", "One or more selected websites are no longer available.")

            await db.fetch(
                """SELECT id FROM mcp_grants
                   WHERE client=$1 AND account=$2 AND audience=$3 ORDER BY id FOR UPDATE""",
                client.client_id, code.account, endpoint.resource,
            )
            grant = await db.fetchval(
                """SELECT g.id FROM mcp_grants g
                   WHERE g.client=$1 AND g.account=$2 AND g.audience=$3
                     AND $4::text[] = ARRAY(SELECT gs.site FROM mcp_grant_sites gs
                                           WHERE gs.grant_id=g.id ORDER BY gs.site)
                   ORDER BY g.created DESC, g.id DESC LIMIT 1""",
                client.client_id, code.account, endpoint.resource, [row["id"] for row in selected],
            )
            digests = (auth.digest(tokens.access_token), auth.digest(tokens.refresh_token))
            if grant is not None:
                await db.execute(
                    """UPDATE mcp_grants SET access_digest=$2,refresh_digest=$3,
                              access_until=now()+interval '15 minutes',
                              refresh_until=now()+interval '30 days',created=now()
                       WHERE id=$1""",
                    grant, *digests,
                )
                await db.execute("DELETE FROM mcp_used_refresh WHERE grant_id=$1", grant)
            else:
                grant = await db.fetchval(
                    """INSERT INTO mcp_grants(client,account,audience,access_digest,refresh_digest)
                       VALUES($1,$2,$3,$4,$5)
                       RETURNING id""",
                    client.client_id, code.account, endpoint.resource, *digests,
                )
                await db.execute(
                    """INSERT INTO mcp_grant_sites(grant_id, site, account)
                       SELECT $1, site, $2 FROM unnest($3::text[]) AS selected(site)""",
                    grant, code.account, code.sites,
                )
            for site in code.sites:
                await audit.record(
                    db, "mcp.approved", actor=code.account, site=site, details={"connection": grant},
                )
        return tokens

    async def load_refresh_token(self, client, refresh_token):
        row = await store.pool.fetchrow(
            f"""SELECT g.* FROM mcp_grants g WHERE g.audience=$2 AND g.refresh_until>now()
                 AND g.client=$3 AND EXISTS(SELECT 1 {active_sites}) AND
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
                f"""UPDATE mcp_grants g SET access_digest=$4,refresh_digest=$5,
                          access_until=now()+interval '15 minutes'
                   WHERE g.refresh_digest=$1 AND g.audience=$2 AND g.client=$3
                     AND g.refresh_until>now()
                     AND EXISTS(SELECT 1 {active_sites})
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
            f"""SELECT g.*, (SELECT jsonb_object_agg(s.id, s.config->>'name') {active_sites}) AS sites
                FROM mcp_grants g WHERE g.access_digest=$1 AND g.audience=$2
                  AND g.access_until>now() AND g.refresh_until>now()""",
            auth.digest(token), endpoint.resource,
        )
        if row and row["sites"]:
            return AccessToken(
                token=token, client_id=row["client"], resource=row["audience"],
                scopes=[endpoint.scope], claims={"sites": json.loads(row["sites"])},
                expires_at=int(row["access_until"].timestamp()),
            )

    async def revoke_token(self, token):
        field = "access_digest" if isinstance(token, AccessToken) else "refresh_digest"
        used_refresh = (
            " OR id=(SELECT grant_id FROM mcp_used_refresh WHERE digest=$1)"
            if isinstance(token, RefreshToken) else ""
        )
        async with store.pool.acquire() as db, db.transaction():
            grant = await db.fetchval(
                f"SELECT id FROM mcp_grants WHERE client=$2 AND ({field}=$1{used_refresh}) FOR UPDATE",
                auth.digest(token.token), token.client_id,
            )
            if grant is not None:
                for row in await db.fetch("SELECT site FROM mcp_grant_sites WHERE grant_id=$1", grant):
                    await audit.record(db, "mcp.revoked_by_client", site=row["site"], details={"connection": grant})
                await db.execute("DELETE FROM mcp_grants WHERE id=$1", grant)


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
    info["token_endpoint_auth_methods_supported"] = client_auth_methods
    info["revocation_endpoint_auth_methods_supported"] = client_auth_methods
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
    sites: list[Annotated[str, Field(min_length=1, max_length=20)]] | None = None
    deny: bool = False


async def consent_request(request_id):
    raw = await store.state.get(redis_key("consent", request_id))
    if not raw:
        raise HTTPException(410, "This connection request expired. Start again from your MCP client.")
    data = json.loads(raw)
    client = await provider.get_client(data["client_id"])
    if not client:
        raise HTTPException(410, "This client registration expired. Reconnect from your MCP client.")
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
    selection = data.sites
    if selection is None:
        selection = [data.site] if data.site else []
    sites = list(dict.fromkeys(selection))
    if not data.deny:
        eligible = await store.pool.fetch(eligible_sites + " AND s.id=ANY($2::text[])", uid, sites)
        if not sites or len(eligible) != len(sites):
            raise HTTPException(403, "Choose websites that have MCP enabled and that you can access.")
    if not await store.state.getdel(redis_key("consent", data.request_id)):
        raise HTTPException(410, "This connection request has already been completed.")
    callback = str(params.redirect_uri)
    if data.deny:
        location = construct_redirect_uri(callback, error="access_denied", state=params.state)
    else:
        code = Code(
            code=secrets.token_urlsafe(32), client_id=client.client_id, account=uid,
            sites=sites, expires_at=time()+120, scopes=[endpoint.scope],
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
           FROM mcp_grant_sites gs JOIN mcp_grants g ON g.id=gs.grant_id
           JOIN mcp_clients c ON c.id=g.client JOIN accounts a ON a.id=g.account
           WHERE gs.site=$1 AND g.refresh_until>now() AND g.audience=$4
             AND (g.account=$2 OR $3) ORDER BY g.created DESC""",
        site, request.state.uid, role == "admin", endpoint.resource,
    )
    return {"url": endpoint.resource, "connections": [dict(row) for row in rows]}


@router.delete("/api/mcp/connections/{site}/{connection}", status_code=204)
async def disconnect(request: Request, site: str, connection: int):
    role = await auth.access(request, site)
    async with store.pool.acquire() as db, db.transaction():
        grant = await db.fetchval(
            """SELECT g.id FROM mcp_grants g
               JOIN mcp_grant_sites gs ON gs.grant_id=g.id
               WHERE gs.site=$1 AND g.id=$2 AND (g.account=$3 OR $4)
                 AND g.audience=$5 FOR UPDATE OF g""",
            site, connection, request.state.uid, role == "admin", endpoint.resource,
        )
        removed = grant is not None and await db.fetchval(
            "DELETE FROM mcp_grant_sites WHERE grant_id=$1 AND site=$2 RETURNING 1", grant, site,
        )
        if removed:
            await audit.record(
                db, "mcp.revoked", actor=request.state.uid, site=site, details={"connection": grant},
            )
            await db.execute(
                """DELETE FROM mcp_grants WHERE id=$1
                   AND NOT EXISTS(SELECT FROM mcp_grant_sites WHERE grant_id=$1)""",
                grant,
            )
    return Response(status_code=204)


async def require_gateway_grant(request: Request):
    endpoint.check_gateway(request)
    grant = await provider.load_access_token(request.headers.get("x-mcp-token", ""))
    if not grant:
        raise HTTPException(401)
    return grant


@router.get("/internal/mcp-access")
async def gateway_access(request: Request):
    await require_gateway_grant(request)
    return Response(status_code=204)
