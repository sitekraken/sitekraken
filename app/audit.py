"""Append administrative activity without storing credentials or setting values."""

import json


async def record(db, action, *, actor=None, site=None, target=None, details=None):
    await db.execute(
        """INSERT INTO audit_events(action, actor, site, target, details)
           VALUES($1,$2,$3,$4,$5)""",
        action, actor, site, target, json.dumps(details or {}),
    )
