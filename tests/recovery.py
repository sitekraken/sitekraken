"""Run only in skbench with its writers paused."""

import asyncio
import json
import os
import secrets
import time

from app import store, stream, worker


async def test():
    assert os.getenv("SKBENCH") == "yes"
    assert not await store.queue.xlen("events")
    key = secrets.token_hex(10)
    row = {
        "site": key,
        "ts": int(time.time()),
        "kind": "view",
        "path": "/test",
        "country": "CA",
        "ref": "Direct",
        "device": "Desktop",
        "visitor": "v",
    }
    assert await stream.enqueue([row, row])
    batch = await stream.claim()
    token, _, rows = batch
    await worker.insert(token, "\n".join(x["data"] for _, x in rows).encode())
    # Simulate the worker dying after insert but before acknowledgment.
    await store.queue.zadd("leases", {token: 0})
    retry = await stream.claim()
    assert retry[0] == token and retry[2] == rows
    assert not await stream.finish(*batch)
    await worker.process(retry)
    data = await store.report(key, 7)
    print(data["total"], data["path"])
    result = await store.sql(
        "SELECT count() FROM events WHERE site={site:String}", param_site=key
    )
    assert int(result.text) == 2
    assert data["total"][0]["views"] == 2 and data["path"][0]["n"] == 2
    assert await stream.enqueue([row])
    failed = await stream.claim()
    await stream.finish(*failed, dead=json.dumps(row))
    assert await store.queue.get("dead:" + failed[0])
    assert not await store.queue.xlen("events")
    await store.close()
    print("Lease recovery, deduplication, dead-letter retention verified")


asyncio.run(test())
