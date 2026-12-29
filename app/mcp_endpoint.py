"""Public addresses and private gateway authentication for MCP."""

import os
import secrets
from typing import Literal
from urllib.parse import urlsplit

from fastapi import HTTPException
from pydantic import AnyHttpUrl


origin = (os.getenv("MCP_PUBLIC_ORIGIN") or os.getenv("RENDER_EXTERNAL_URL")
          or "http://127.0.0.1:8140").rstrip("/")
url = urlsplit(origin)
if (not url.hostname or url.username or url.password or url.path or url.query
        or url.fragment or url.scheme not in {"http", "https"}
        or (url.scheme == "http" and url.hostname not in {"localhost", "127.0.0.1"})):
    raise ValueError("Set MCP_PUBLIC_ORIGIN to the public HTTPS origin or an HTTP loopback origin.")

origin = str(AnyHttpUrl(origin)).rstrip("/")
resource = origin + "/bridge/mcp"
metadata_path = "/.well-known/oauth-protected-resource/bridge/mcp"
scope = "analytics:read"
ClickKind = Literal["button", "link"]
ClickGroup = Literal["control", "label", "path", "destination", "day"]


def check_gateway(request):
    expected = "Bearer " + os.environ["MCP_BACKEND_SECRET"]
    if not secrets.compare_digest(
        request.headers.get("authorization", "").encode(), expected.encode()
    ):
        raise HTTPException(401)
