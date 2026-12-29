"""Apply per-site ClickHouse retention across raw events and all rollups."""

import asyncio
import logging
from calendar import monthrange
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta

from . import store

log = logging.getLogger(__name__)
tables = {
    "events": "ts",
    "hourly": "ts",
    "breakdown": "ts",
    "click_counts": "ts",
    "daily_views": "day",
}


async def prune(configs):
    today = datetime.now(UTC).date()
    for table, column in tables.items():
        groups = defaultdict(list)
        for site, config in configs.items():
            days = config.get("retention_days")
            if days == 0:
                continue
            groups[days].append(site)
        for days, sites in groups.items():
            if days is None and table == "daily_views":
                year = today.year - 2
                day = min(today.day, monthrange(year, today.month)[1])
                cutoff = date(year, today.month, day) + timedelta(days=1)
            else:
                cutoff = today - timedelta(days=(days or 90) - 1)
            if cutoff <= date(1970, 1, 1):
                continue
            for offset in range(0, len(sites), 100):
                batch = sites[offset:offset + 100]
                keys = ", ".join(f"{{site{i}:String}}" for i in range(len(batch)))
                await store.sql(
                    f"DELETE FROM {table} WHERE site IN ({keys}) AND {column} < {{cutoff:Date}}",
                    lightweight_deletes_sync=1,
                    param_cutoff=cutoff.isoformat(),
                    **{f"param_site{i}": site for i, site in enumerate(batch)},
                )


async def run():
    while True:
        try:
            async with store.pool.acquire() as db:
                if await db.fetchval("SELECT pg_try_advisory_lock(8141)"):
                    try:
                        if not await store.state.exists("retention:completed"):
                            rows = await db.fetch(
                                "SELECT id, (config->>'retention_days')::int AS retention_days FROM sites"
                            )
                            await prune({row["id"]: row for row in rows})
                            await store.state.set("retention:completed", "1", ex=3600)
                    finally:
                        await db.execute("SELECT pg_advisory_unlock(8141)")
        except Exception:
            log.exception("Analytics retention sweep failed. It will be retried.")
        await asyncio.sleep(300)
