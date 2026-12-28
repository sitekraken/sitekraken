"""Check the history window only on an isolated skbench deployment."""

import asyncio
import os
import secrets

from app import store


async def verify():
    assert os.environ.get("SKBENCH") == "yes"
    site = secrets.token_hex(10)
    try:
        await store.sql(
            """INSERT INTO daily_views SELECT {site:String},
            subtractMonths(toDate(now('UTC')), number), 1 FROM numbers(26)""",
            param_site=site,
        )
        rows = await store.history(site)
        assert len(rows) == 24 and sum(row["views"] for row in rows) == 24, rows
        result = await store.sql(
            """SELECT (SELECT sum(views) FROM daily_views WHERE day>=today()-89 AND site!={site:String}),
            (SELECT sum(n) FROM hourly WHERE ts>=toStartOfDay(now('UTC'))-INTERVAL 89 DAY)""",
            param_site=site,
        )
        daily, hourly = map(int, result.text.strip().split())
        assert daily == hourly, (daily, hourly)
        print("24-month window verified. Recent page views match:", daily)
    finally:
        await store.sql(
            "ALTER TABLE daily_views DELETE WHERE site={site:String} SETTINGS mutations_sync=1",
            param_site=site,
        )
        await store.close()


asyncio.run(verify())
