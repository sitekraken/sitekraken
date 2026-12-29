"""Stateless MCP gateway. No database credentials or dashboard sessions."""

import asyncio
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


environment_oauth = OAuthSettings.from_environment()
shared_token = os.getenv("MCP_TOKEN", "")
metadata_path = "/.well-known/oauth-protected-resource/bridge/mcp"
backend_url = f"http://{os.getenv('API_HOST', 'api')}:8000/internal/"
backend_auth = {"Authorization": "Bearer " + os.environ["MCP_BACKEND_SECRET"]}


async def current_oauth():
    async with httpx.AsyncClient(timeout=3, trust_env=False) as client:
        response = await client.get(backend_url + "mcp-config", headers=backend_auth)
        response.raise_for_status()
        settings = response.json()
    return (
        OAuthSettings(**settings, public_only=True) if settings else environment_oauth
    )


async def oauth_metadata(request):
    oauth = request.state.oauth
    return JSONResponse(oauth.metadata()) if oauth else Response(status_code=404)


app.routes.insert(0, Route(metadata_path, oauth_metadata))


async def authorize(request, call_next):
    try:
        oauth = await current_oauth()
    except (httpx.HTTPError, ValueError):
        return Response(status_code=503)
    if request.url.path == metadata_path:
        request.state.oauth = oauth
        return await call_next(request)
    authorization = request.headers.get("authorization", "")
    if not oauth:
        if not shared_token:
            return Response(status_code=503)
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
        async with asyncio.timeout(10), introspection_client() as client:
            error = await oauth.introspect(match[1], client)
    except (httpx.HTTPError, ValueError, OSError):
        return Response(status_code=503)
    if error:
        return Response(
            status_code=403 if error == "insufficient_scope" else 401,
            headers={"WWW-Authenticate": oauth.challenge(error)},
        )
    return await call_next(request)


async def read(**params):
    async with httpx.AsyncClient(timeout=15, trust_env=False) as client:
        response = await client.get(
            backend_url + "reports",
            params=params,
            headers=backend_auth,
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
