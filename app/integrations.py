"""Stateless MCP gateway. No database credentials or dashboard sessions."""

import os
import secrets

import httpx
from mcp.server.fastmcp import FastMCP
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

mcp = FastMCP("SiteKraken", stateless_http=True, json_response=True)
app = mcp.streamable_http_app()


async def authorize(request, call_next):
    expected = "Bearer " + os.environ["MCP_TOKEN"]
    if not secrets.compare_digest(
        request.headers.get("authorization", "").encode(), expected.encode()
    ):
        return Response(status_code=401)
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
