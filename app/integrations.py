"""Stateless MCP gateway. No database credentials or dashboard sessions."""

import os
import re
from typing import Annotated

import httpx
from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
from pydantic import Field
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from . import mcp_endpoint as endpoint

mcp = FastMCP("SiteKraken", stateless_http=True, json_response=True)
app = mcp.streamable_http_app()


backend_url = f"http://{os.getenv('API_HOST', 'api')}:8000/internal/"
backend_auth = {"Authorization": "Bearer " + os.environ["MCP_BACKEND_SECRET"]}
read_only = ToolAnnotations(readOnlyHint=True)
Site = Annotated[str, Field(min_length=1, max_length=20, description="Website ID from websites.")]
Days = Annotated[int, Field(ge=1, le=90, description="UTC calendar days, including today.")]
Limit = Annotated[int, Field(ge=1, le=100)]


def unauthorized():
    challenge = f'Bearer resource_metadata="{endpoint.origin}{endpoint.metadata_path}", scope="{endpoint.scope}"'
    return Response(status_code=401, headers={"WWW-Authenticate": challenge})


async def authorize(request, call_next):
    authorization = request.headers.get("authorization", "")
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
    headers = {**backend_auth, "X-MCP-Token": request.state.oauth_token}
    async with httpx.AsyncClient(timeout=15, trust_env=False) as client:
        response = await client.get(backend_url + "reports", params=params, headers=headers)
        if response.status_code in {401, 403}:
            raise ValueError("This connection does not have access to that site.")
        response.raise_for_status()
        return response.json()


@mcp.tool(annotations=read_only)
async def analytics(site: str, days: int = 30) -> dict:
    """Read traffic totals, bounce counts, daily trends, hourly heatmap, pages, devices, countries and referrers."""
    if not site or not 1 <= days <= 90:
        raise ValueError("Invalid site or range")
    return await read(site=site, days=days)


@mcp.tool(annotations=read_only)
async def traffic_history(site: str) -> list:
    """Daily page view counts for up to 24 months. Missing days have no recorded data."""
    if not site:
        raise ValueError("Select a site")
    return await read(site=site, history=True)


@mcp.tool(annotations=read_only)
async def websites() -> dict:
    """List the website IDs and names available to this connection."""
    return await read()


@mcp.tool(annotations=read_only)
async def click_events(
    site: Site,
    days: Days = 30,
    kind: endpoint.ClickKind | None = None,
    path: Annotated[str, Field(max_length=200)] = "",
    label: Annotated[str, Field(max_length=64)] = "",
    destination: Annotated[str, Field(max_length=1024)] = "",
    group_by: endpoint.ClickGroup = "control",
    limit: Limit = 50,
) -> dict:
    """Count button and link clicks. Optionally filter by kind, exact source path, exact control label,
    or exact stored destination URL. Group by control (path, label and destination), label, path,
    destination or UTC day. Totals include every match; the row limit applies per kind."""
    filters = {"kind": kind} if kind else {}
    return await read(
        site=site, days=days, report_type="clicks", path=path, label=label, destination=destination,
        group_by=group_by, limit=limit, **filters,
    )


@mcp.tool(annotations=read_only)
async def consent_stats(site: Site, days: Days = 30) -> dict:
    """Count recorded built-in banner approvals and historical declines by UTC day.
    Current declines are not collected, so these counts cannot establish an acceptance rate."""
    return await read(site=site, days=days, report_type="consent")


@mcp.tool(annotations=read_only)
async def accessibility_stats(site: Site, days: Days = 30) -> dict:
    """Count accessibility widget opens, closes, resets and preference changes by option."""
    return await read(site=site, days=days, report_type="accessibility")


@mcp.tool(annotations=read_only)
async def feedback_stats(site: Site, days: Days = 30) -> dict:
    """Count feedback submissions, unrated responses, ratings by scale and feedback widget interactions."""
    return await read(site=site, days=days, report_type="feedback")


@mcp.tool(annotations=read_only)
async def journey_stats(site: Site, days: Days = 30, limit: Limit = 50) -> dict:
    """Read aggregate journey actions, section impressions, scroll depth and common page transitions.
    Page flow uses the latest 5,000 recorded page steps; limit controls the number of transitions returned."""
    return await read(site=site, days=days, report_type="journeys", limit=limit)


@mcp.tool(annotations=read_only)
async def live_visitors(site: Site) -> dict:
    """Count active browser tabs seen over the last 90 seconds."""
    return await read(site=site, report_type="live")


app.add_middleware(BaseHTTPMiddleware, dispatch=authorize)
