import time

from .store import queue, state


async def observe(start, status):
    async with state.pipeline(transaction=False) as pipe:
        pipe.lpush("metrics:api", int((time.monotonic() - start) * 1000))
        pipe.ltrim("metrics:api", 0, 999)
        pipe.incr("metrics:status:" + str(status))
        await pipe.execute()


async def snapshot():
    result = {
        "queued_including_leased": await queue.xlen("events"),
        "leased_batches": await queue.zcard("leases"),
    }
    await queue.zremrangebyscore("dead", 0, time.time() - 604800)
    result["dead_batches"] = await queue.zcard("dead")
    for name, conn in (("state", state), ("queue", queue)):
        result[name + "_bytes"] = (await conn.info("memory"))["used_memory"]
    for metric in (
        "inserted",
        "last_write",
        "rejected_events",
        "status:429",
        "status:503",
    ):
        result[metric] = int(await state.get("metrics:" + metric) or 0)
    for metric in ("api", "reports", "writes"):
        samples = sorted(map(int, await state.lrange("metrics:" + metric, 0, 999)))
        result[metric + "_ms"] = (
            {f"p{p}": samples[int((len(samples) - 1) * p / 100)] for p in (50, 95, 99)}
            if samples
            else {}
        )
    return result
