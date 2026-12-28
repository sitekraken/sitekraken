"""Retry one quarantined batch with its original ClickHouse deduplication token."""

import asyncio
import re
import sys

from . import store
from .worker import insert


async def replay(token):
    if not re.fullmatch("[0-9a-f]{32}", token):
        raise SystemExit("Expected a batch ID from the worker log.")
    key = "dead:" + token
    body = await store.queue.get(key)
    if not body:
        raise SystemExit("Batch not found or expired.")
    await insert(token, body.encode())
    async with store.queue.pipeline() as pipe:
        pipe.delete(key)
        pipe.zrem("dead", token)
        await pipe.execute()
    await store.close()


if __name__ == "__main__":
    asyncio.run(replay(sys.argv[1]))
