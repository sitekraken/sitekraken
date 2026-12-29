"""Stateless MCP gateway. No database credentials or dashboard sessions."""

import os
import re
import secrets

import httpx
from mcp.server.fastmcp import FastMCP
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from .mcp_oauth import OAuthSettings, introspection_client

mcp = FastMCP("SiteKraken", stateless_http=True, json_response=True)
app = mcp.streamable_http_app()


oauth = OAuthSettings.from_environment()
shared_token = os.getenv("MCP_TOKEN", "")
if not oauth and not shared_token:
    raise ValueError("Set MCP_TOKEN or configure MCP OAuth")


async def oauth_metadata(request):
    return JSONResponse(oauth.metadata())


if oauth:
    app.routes.insert(
        0, Route("/.well-known/oauth-protected-resource/bridge/mcp", oauth_metadata)
    )


async def authorize(request, call_next):
    if oauth and request.url.path == "/.well-known/oauth-protected-resource/bridge/mcp":
        return await call_next(request)
    authorization = request.headers.get("authorization", "")
    if not oauth:
        expected = "Bearer " + shared_token
        if not secrets.compare_digest(authorization.encode(), expected.encode()):
            return Response(status_code=401, headers={"WWW-Authenticate": "Bearer"})
        return await call_next(request)

    match = re.fullmatch(
        r"Bearer ([A-Za-z0-9._~+/=-]{1,8192})", authorization, re.IGNORECASE
    )
    if not match:
        return Response(
            status_code=401, headers={"WWW-Authenticate": oauth.challenge()}
        )
    try:
        async with introspection_client() as client:
            error = await oauth.introspect(match[1], client)
    except (httpx.HTTPError, ValueError):
        return Response(status_code=503)
    if error:
        return Response(
            status_code=403 if error == "insufficient_scope" else 401,
            headers={"WWW-Authenticate": oauth.challenge(error)},
        )
    return await call_next(request)


async def read(**params):
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(
            f"http://{os.getenv('API_HOST', 'api')}:8000/internal/reports",
            params=params,
            headers={"Authorization": "Bearer " + os.environ["MCP_BACKEND_SECRET"]},
        )
        response.raise_for_status()
        return response.json()


@mcp.tool()
async def analytics(site: str, days: int = 30) -> dict:
    """Read aggregate traffic for an MCP-enabled site over 1–90 UTC days."""
    if not site or not 1 <= days <= 90:
        raise ValueError("Invalid site or range")
    return await read(site=site, days=days)


@mcp.tool()
async def traffic_history(site: str) -> list:
    """Daily page view counts for up to 24 months. Missing days have no recorded data."""
    if not site:
        raise ValueError("Select a site")
    return await read(site=site, history=True)


@mcp.tool()
async def websites() -> dict:
    """List enabled IDs and names."""
    return await read()


app.add_middleware(BaseHTTPMiddleware, dispatch=authorize)
