"""Collect only the fields used for aggregate or consented click reports."""

import re
import time
from urllib.parse import unquote, urlsplit

from fastapi import HTTPException

PRIVATE_SEGMENT = re.compile(r"@|[a-f0-9-]{12,}|^[0-9]{6,}$", re.IGNORECASE)


def destination(value):
    if not value or any(c.isspace() for c in value) or "\\" in value:
        return ""
    try:
        url = urlsplit(value)
        if url.scheme not in ("http", "https") or not url.hostname:
            return ""
        host = url.hostname
        if ":" in host:
            host = f"[{host}]"
        if url.port and (url.scheme, url.port) not in {("http", 80), ("https", 443)}:
            host += f":{url.port}"
    except ValueError:
        return ""
    path = "/".join(
        ":redacted" if PRIVATE_SEGMENT.search(unquote(part)) else part
        for part in (url.path or "/").split("/")
    )
    return f"{url.scheme}://{host}{path}"[:1024]


def row(key, config, event):
    if not config.get("clicks", True):
        raise HTTPException(403)
    result = {
        "kind": event.kind,
        "site": key,
        "ts": int(time.time()),
        "path": event.path,
        "target": event.target or "Unlabeled",
        "destination": destination(event.destination),
    }
    if event.journey:
        if not config.get("journeys") or not event.seq:
            raise HTTPException(403)
        result.update(
            journey=event.journey,
            seq=event.seq,
            section=event.section,
            depth=event.depth,
        )
    return result
