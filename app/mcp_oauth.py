"""OAuth resource configuration and token introspection for MCP."""

import os
import re
from dataclasses import dataclass, field
from time import time
from urllib.parse import quote_plus, urlsplit

import httpx


def https_url(value, name):
    if not value or not re.fullmatch(r"https://[A-Za-z0-9._~:%+/@\[\]-]+", value):
        raise ValueError(f"Set {name} to a valid HTTPS URL")
    url = urlsplit(value)
    if (
        url.scheme != "https"
        or not url.hostname
        or url.username is not None
        or url.query
        or url.fragment
    ):
        raise ValueError(f"Set {name} to a valid HTTPS URL")
    return value


@dataclass(frozen=True)
class OAuthSettings:
    issuer: str
    resource: str
    introspection_url: str
    client_id: str
    client_secret: str = field(repr=False)
    scope: str

    @classmethod
    def from_environment(cls):
        issuer = os.getenv("MCP_OAUTH_ISSUER", "")
        if not issuer:
            return None
        scope = os.getenv("MCP_OAUTH_SCOPE", "analytics:read")
        if not re.fullmatch(r"[A-Za-z0-9._:/-]+", scope):
            raise ValueError("MCP_OAUTH_SCOPE must be a single scope")
        resource = https_url(os.getenv("MCP_OAUTH_RESOURCE", ""), "MCP_OAUTH_RESOURCE")
        if urlsplit(resource).path != "/bridge/mcp":
            raise ValueError("MCP_OAUTH_RESOURCE must end with /bridge/mcp")
        client_id = os.getenv("MCP_OAUTH_CLIENT_ID", "")
        secret = os.getenv("MCP_OAUTH_CLIENT_SECRET", "")
        if not client_id or not secret:
            raise ValueError("Configure MCP OAuth introspection client credentials")
        return cls(
            issuer=https_url(issuer, "MCP_OAUTH_ISSUER"),
            resource=resource,
            introspection_url=https_url(
                os.getenv("MCP_OAUTH_INTROSPECTION_URL", ""),
                "MCP_OAUTH_INTROSPECTION_URL",
            ),
            client_id=client_id,
            client_secret=secret,
            scope=scope,
        )

    @property
    def metadata_url(self):
        return (
            self.resource.removesuffix("/bridge/mcp")
            + "/.well-known/oauth-protected-resource/bridge/mcp"
        )

    def metadata(self):
        return {
            "resource": self.resource,
            "authorization_servers": [self.issuer],
            "scopes_supported": [self.scope],
            "bearer_methods_supported": ["header"],
        }

    def challenge(self, error=None):
        value = f'Bearer resource_metadata="{self.metadata_url}", scope="{self.scope}"'
        return f'{value}, error="{error}"' if error else value

    async def introspect(self, token, client):
        response = await client.post(
            self.introspection_url,
            auth=(quote_plus(self.client_id), quote_plus(self.client_secret)),
            data={"token": token, "token_type_hint": "access_token"},
        )
        response.raise_for_status()
        grant = response.json()
        if not isinstance(grant, dict) or grant.get("active") is not True:
            return "invalid_token"
        audience = grant.get("aud")
        if not (
            audience == self.resource
            or (isinstance(audience, list) and self.resource in audience)
        ):
            return "invalid_token"
        if grant.get("iss", self.issuer) != self.issuer:
            return "invalid_token"
        expires = grant.get("exp")
        if expires is not None and (type(expires) is not int or expires <= time()):
            return "invalid_token"
        scope = grant.get("scope")
        if not isinstance(scope, str) or self.scope not in scope.split():
            return "insufficient_scope"
        return None


def introspection_client():
    return httpx.AsyncClient(timeout=5, follow_redirects=False)
