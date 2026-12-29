"""Stateless MCP gateway. No database credentials or dashboard sessions."""

import os
import re
import secrets

import httpx
from mcp.server.fastmcp import FastMCP
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from . import mcp_endpoint as endpoint

mcp = FastMCP("SiteKraken", stateless_http=True, json_response=True)
app = mcp.streamable_http_app()


shared_token = os.getenv("MCP_TOKEN", "")
backend_url = f"http://{os.getenv('API_HOST', 'api')}:8000/internal/"
backend_auth = {"Authorization": "Bearer " + os.environ["MCP_BACKEND_SECRET"]}


def unauthorized():
    challenge = f'Bearer resource_metadata="{endpoint.origin}{endpoint.metadata_path}", scope="{endpoint.scope}"'
    return Response(status_code=401, headers={"WWW-Authenticate": challenge})


async def authorize(request, call_next):
    authorization = request.headers.get("authorization", "")
    if shared_token and secrets.compare_digest(
        authorization.encode(), ("Bearer " + shared_token).encode()
    ):
        return await call_next(request)
    match = re.fullmatch(r"Bearer ([A-Za-z0-9_-]{43})", authorization, re.IGNORECASE)
    if not match:
        return unauthorized()
    token = match[1]
    try:
        async with httpx.AsyncClient(timeout=3, trust_env=False) as client:
            response = await client.get(
                backend_url + "mcp-access",
                headers={**backend_auth, "X-MCP-Token": token},
            )
    except httpx.HTTPError:
        return Response(status_code=503)
    if response.status_code != 204:
        return unauthorized() if response.status_code == 401 else Response(status_code=503)
    request.state.oauth_token = token
    return await call_next(request)


async def read(**params):
    request = mcp.get_context().request_context.request
    token = getattr(request.state, "oauth_token", None)
    headers = {**backend_auth, **({"X-MCP-Token": token} if token else {})}
    async with httpx.AsyncClient(timeout=15, trust_env=False) as client:
        response = await client.get(backend_url + "reports", params=params, headers=headers)
        if response.status_code in {401, 403}:
            raise ValueError("This connection does not have access to that site.")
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
