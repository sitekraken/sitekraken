import asyncio
import logging
import signal
import time

import httpx
from redis.exceptions import RedisError

from . import store, stream

log = logging.getLogger(__name__)


async def insert(token, body):
    await store.sql(
        "INSERT INTO events FORMAT JSONEachRow",
        body,
        insert_deduplication_token=token,
        deduplicate_blocks_in_dependent_materialized_views=1,
    )


async def process(batch):
    token, owner, rows = batch
    body = "\n".join(row["data"] for _, row in rows)
    start = time.monotonic()
    for attempt in range(3):
        try:
            await insert(token, body.encode())
            break
        except httpx.HTTPError:
            log.warning("Failed batch %s attempt %s", token, attempt + 1)
            await asyncio.sleep(2**attempt)
    else:
        await stream.finish(token, owner, rows, body)
        log.error("Batch %s moved to dead letters", token)
        return
    await stream.finish(token, owner, rows)
    async with store.state.pipeline(transaction=False) as pipe:
        pipe.incrby("metrics:inserted", len(rows))
        pipe.lpush("metrics:writes", int(1000 * (time.monotonic() - start)))
        pipe.ltrim("metrics:writes", 0, 999)
        pipe.set("metrics:last_write", int(time.time()))
        await pipe.execute()


async def run():
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(sig, stop.set)
    while not stop.is_set():
        try:
            batch = await stream.claim()
            if batch:
                await process(batch)
                if len(batch[2]) >= stream.BATCH_SIZE:
                    continue
        except RedisError:
            log.warning("Valkey unavailable, unfinished leases will be recovered")
        await asyncio.sleep(stream.INTERVAL)
    await store.close()


if __name__ == "__main__":
    asyncio.run(run())
