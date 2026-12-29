"""Server owner controls for the installation-wide MCP connection."""

import base64
import json
import os
import re
import secrets
from urllib.parse import urlsplit

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

from . import auth, store
from .mcp_oauth import https_url

router = APIRouter()


class OAuthForm(BaseModel):
    model_config = {"extra": "forbid"}

    issuer: str = Field(max_length=512)
    resource: str = Field(max_length=512)
    introspection_url: str = Field(max_length=512)
    client_id: str = Field(min_length=1, max_length=512)
    client_secret: str = Field(default="", max_length=4096, repr=False)
    scope: str = Field(default="analytics:read", max_length=128)

    @field_validator("issuer", "resource", "introspection_url")
    @classmethod
    def url(cls, value, info):
        value = value.strip()
        names = {
            "issuer": "the issuer",
            "resource": "the MCP server URL",
            "introspection_url": "the token introspection endpoint",
        }
        https_url(value, names[info.field_name])
        if info.field_name == "resource" and urlsplit(value).path != "/bridge/mcp":
            raise ValueError("The MCP server URL must end with /bridge/mcp.")
        return value

    @field_validator("scope")
    @classmethod
    def single_scope(cls, value):
        value = value.strip()
        if not re.fullmatch(r"[A-Za-z0-9._:/-]+", value):
            raise ValueError("Enter a single OAuth scope.")
        return value


def check_gateway(request):
    expected = "Bearer " + os.environ["MCP_BACKEND_SECRET"]
    if not secrets.compare_digest(
        request.headers.get("authorization", "").encode(), expected.encode()
    ):
        raise HTTPException(401)


def secret_store():
    key = HKDF(
        algorithm=hashes.SHA256(), length=32, salt=None, info=b"sitekraken-mcp-oauth"
    ).derive(os.environ["MCP_BACKEND_SECRET"].encode())
    return Fernet(base64.urlsafe_b64encode(key))


def summary(row, owner):
    if row:
        result = {
            "mode": "oauth",
            "source": "dashboard",
            **{field: row[field] for field in ("issuer", "resource", "scope")},
        }
        if owner:
            result.update(
                client_id=row["client_id"], introspection_url=row["introspection_url"]
            )
    elif issuer := os.getenv("MCP_OAUTH_ISSUER"):
        result = {
            "mode": "oauth",
            "source": "environment",
            "issuer": issuer,
            "resource": os.getenv("MCP_OAUTH_RESOURCE", ""),
            "scope": os.getenv("MCP_OAUTH_SCOPE", "analytics:read"),
        }
    else:
        result = {"mode": "token"}
    return {**result, "editable": bool(owner)}


@router.get("/api/mcp-config")
async def connection(request: Request):
    row = await store.pool.fetchrow(
        "SELECT mcp_oauth, owner=$1 AS editable FROM server_settings",
        request.state.uid,
    )
    return summary(json.loads(row["mcp_oauth"] or "null"), row["editable"])


@router.put("/api/mcp-config")
async def configure(request: Request, data: OAuthForm):
    await auth.require_owner(request)
    async with store.pool.acquire() as db, db.transaction():
        old = json.loads(
            await db.fetchval("SELECT mcp_oauth FROM server_settings FOR UPDATE")
            or "null"
        )
        values = data.model_dump(exclude={"client_secret"})
        if data.client_secret:
            values["client_secret"] = (
                secret_store().encrypt(data.client_secret.encode()).decode()
            )
        elif old and all(
            old[field] == values[field]
            for field in ("issuer", "introspection_url", "client_id")
        ):
            values["client_secret"] = old["client_secret"]
        else:
            raise HTTPException(
                400, "Enter the client secret from your OAuth provider."
            )
        await db.execute("UPDATE server_settings SET mcp_oauth=$1", json.dumps(values))
    return summary(values, True)


@router.delete("/api/mcp-config", status_code=204)
async def remove(request: Request):
    await auth.require_owner(request)
    await store.pool.execute("UPDATE server_settings SET mcp_oauth=NULL")
    return Response(status_code=204)


@router.get("/internal/mcp-config")
async def gateway_connection(request: Request):
    check_gateway(request)
    row = await store.pool.fetchval("SELECT mcp_oauth FROM server_settings")
    if row is None:
        return None
    config = json.loads(row)
    try:
        config["client_secret"] = (
            secret_store().decrypt(config["client_secret"].encode()).decode()
        )
    except InvalidToken:
        raise HTTPException(503, "Save the OAuth client secret again.") from None
    return config
