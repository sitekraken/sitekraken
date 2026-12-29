"""OAuth resource configuration and token introspection for MCP."""

import asyncio
import json
import os
import re
import socket
from dataclasses import dataclass, field
from ipaddress import ip_address, ip_network
from time import time
from urllib.parse import quote_plus, urlsplit

import httpx

ipv6_public = ip_network("2000::/3")


def https_url(value, name):
    if not value or not re.fullmatch(r"https://[A-Za-z0-9._~:%+/@\[\]-]+", value):
        raise ValueError(f"Set {name} to a valid HTTPS URL")
    try:
        url = urlsplit(value)
        port = url.port
    except ValueError:
        raise ValueError(f"Set {name} to a valid HTTPS URL") from None
    if (
        url.scheme != "https"
        or not url.hostname
        or url.username is not None
        or port == 0
        or url.query
        or url.fragment
    ):
        raise ValueError(f"Set {name} to a valid HTTPS URL")
    return value


async def public_endpoint(value):
    url = httpx.URL(value)
    async with asyncio.timeout(4):
        addresses = await asyncio.get_running_loop().getaddrinfo(
            url.host, url.port or 443, type=socket.SOCK_STREAM
        )
    for _, _, _, _, (address, *_) in addresses:
        ip = ip_address(address)
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if (
            not ip.is_global
            or ip.is_multicast
            or ip.is_reserved
            or (ip.version == 6 and (ip not in ipv6_public or ip.sixtofour))
        ):
            raise ValueError("Use a publicly reachable HTTPS introspection endpoint.")
    # Connect to the validated address, while verifying TLS for the provider.
    return url.copy_with(host=addresses[0][4][0]), url


@dataclass(frozen=True)
class OAuthSettings:
    issuer: str
    resource: str
    introspection_url: str
    client_id: str
    client_secret: str = field(repr=False)
    scope: str
    public_only: bool = False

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
        endpoint = self.introspection_url
        options = {}
        if self.public_only:
            endpoint, original = await public_endpoint(endpoint)
            options = {
                "headers": {"Host": original.netloc.decode()},
                "extensions": {"sni_hostname": original.host},
            }
        async with client.stream(
            "POST",
            endpoint,
            auth=(quote_plus(self.client_id), quote_plus(self.client_secret)),
            data={"token": token, "token_type_hint": "access_token"},
            **options,
        ) as response:
            response.raise_for_status()
            body = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=8192):
                body.extend(chunk)
                if len(body) > 65536:
                    raise ValueError("Introspection response is too large")
            grant = json.loads(body)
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
    return httpx.AsyncClient(timeout=5, follow_redirects=False, trust_env=False)
