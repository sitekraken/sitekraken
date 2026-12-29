import asyncio
import json
import os
import time
from datetime import UTC, datetime

import asyncpg
import httpx
from redis.asyncio import Redis

from .path_flow import path_flow


def connection(host):
    return Redis(
        host=host,
        password=os.environ["KV_PASSWORD"],
        socket_timeout=5,
        socket_connect_timeout=3,
        decode_responses=True,
    )


state = connection(os.getenv("STATE_HOST", "state"))
queue = connection(os.getenv("QUEUE_HOST", "queue"))
client = httpx.AsyncClient(
    base_url=f"http://{os.getenv('DB_HOST', 'db')}:8123",
    auth=("kraken", os.environ["DB_PASSWORD"]),
    timeout=20,
)
pool = None


async def connect():
    global pool
    pool = await asyncpg.create_pool(
        host=os.getenv("PG_HOST", "postgres"),
        user="kraken",
        password=os.environ["PG_PASSWORD"],
        min_size=1,
        max_size=8,
        command_timeout=10,
    )


async def close():
    await asyncio.gather(state.aclose(), queue.aclose(), client.aclose())
    if pool:
        await pool.close()


async def sites():
    return {
        r["id"]: json.loads(r["config"])
        for r in await pool.fetch("SELECT * FROM sites ORDER BY created,id")
    }


async def site(key):
    cache = "config:" + key
    value = await state.get(cache)
    if not value:
        value = await pool.fetchval("SELECT config FROM sites WHERE id=$1", key)
        if not value:
            return {}
        await state.set(cache, value, ex=60, nx=True)
    return json.loads(value)


async def save(key, config):
    value = json.dumps(config)
    async with pool.acquire() as db, db.transaction():
        await db.execute(
            "INSERT INTO sites(id,config) VALUES ($1,$2) ON CONFLICT(id) DO UPDATE SET config=excluded.config",
            key,
            value,
        )
    await state.set("config:" + key, value, ex=60)


async def sql(query, body=b"", **params):
    result = await client.post(
        "/", params={"query": query, "wait_end_of_query": 1, **params}, content=body
    )
    result.raise_for_status()
    return result


async def report(site_id, days, feedback=False):
    journeys = feedback and (await site(site_id)).get("journeys", False)
    key = f"report:v9:{int(journeys)}:{site_id}:{days}:{int(feedback)}:{datetime.now(UTC).date()}"
    if cached := await state.get(key):
        return json.loads(cached)
    start = time.monotonic()
    where = """WHERE site={site:String} AND ts >= toStartOfDay(now('UTC')) - INTERVAL {back:UInt16} DAY"""

    async def rows(query):
        result = await sql(
            query + " FORMAT JSONEachRow",
            param_site=site_id,
            param_back=days - 1,
            output_format_json_quote_64bit_integers=0,
            max_execution_time=8,
            max_memory_usage=250000000,
        )
        return [json.loads(line) for line in result.text.splitlines()]

    queries = {
        # Pair only visit signals. Duplicate delivery and orphan engagements
        # cannot increase the denominator or create negative bounce counts.
        "bounce": """SELECT dim.1 AS dimension, dim.2 AS label,
            count() AS visits, countIf(active=0) AS bounces FROM (
                SELECT target, minIf(ts,kind='visit') AS started,
                    argMinIf(path,ts,kind='visit') AS landing,
                    countIf(kind='engaged') AS active FROM events """
        + where
        + """ AND kind IN ('visit','engaged')
                GROUP BY target HAVING countIf(kind='visit')>0 AND started <= now()-10
            ) ARRAY JOIN [('day',toString(toDate(started))),('landing',landing)] AS dim
            GROUP BY dimension,label ORDER BY visits DESC,label LIMIT 90 BY dimension
            SETTINGS max_bytes_before_external_group_by=100000000""",
        "series": "SELECT toDate(ts) day,sum(n) views,uniqMerge(visitors) visitors FROM hourly "
        + where
        + " GROUP BY day ORDER BY day",
        "heat": "SELECT toDayOfWeek(ts) d,toHour(ts) h,sum(n) n FROM hourly "
        + where
        + " GROUP BY d,h",
        "total": "SELECT sum(n) views,uniqMerge(visitors) visitors,uniqMerge(pages) pages,uniqMerge(countries) countries FROM hourly "
        + where,
        "breakdown": "SELECT dimension,label,sum(n) AS hits FROM breakdown "
        + where
        + " GROUP BY dimension,label ORDER BY hits DESC,label LIMIT 20 BY dimension",
    }
    if feedback:
        queries["clicks"] = (
            "SELECT kind,path,target,destination,sum(n) hits FROM click_counts "
            + where
            + " GROUP BY kind,path,target,destination ORDER BY hits DESC,path,target,destination LIMIT 50 BY kind"
        )
        queries["widgets"] = (
            "SELECT kind,target AS label,count() n FROM events "
            + where
            + " AND kind IN ('accessibility','feedback_widget','consent','enabled','disabled','retained') GROUP BY kind,target ORDER BY n DESC,target"
        )
        queries["feedback"] = (
            "SELECT ts,message,rating,rating_scale,path FROM events "
            + where
            + " AND kind='feedback' ORDER BY ts DESC LIMIT 50"
        )
    if journeys:
        queries["actions"] = (
            "SELECT kind,path,target,section,count() n,round(avg(depth)) depth FROM events "
            + where
            + " AND journey!='' AND kind IN ('button','link','section','scroll') GROUP BY kind,path,target,section ORDER BY n DESC LIMIT 20 BY kind"
        )
        queries["path_pages"] = (
            "SELECT journey,seq,path FROM events "
            + where
            + " AND journey!='' AND kind='page' ORDER BY ts DESC,seq DESC LIMIT 5000"
        )
        queries["steps"] = (
            "SELECT journey,ts,seq,path,kind,target,destination,section,depth FROM events "
            + where
            + " AND journey!='' ORDER BY ts DESC,seq DESC LIMIT 500"
        )
    data = dict(
        zip(queries, await asyncio.gather(*(rows(q) for q in queries.values())))
    )
    bounce = data.pop("bounce")
    data["bounce_days"] = [r for r in bounce if r["dimension"] == "day"]
    data["landings"] = [r for r in bounce if r["dimension"] == "landing"][:20]
    if journeys:
        data["path_flow"] = path_flow(data.pop("path_pages"))
        grouped = {}
        for step in data.pop("steps"):
            grouped.setdefault(step.pop("journey"), []).append(step)
        data["journeys"] = [
            sorted(steps, key=lambda row: row["seq"])
            for steps in list(grouped.values())[:10]
        ]
    data.update({k: [] for k in ("path", "device", "country", "ref")})
    for row in data.pop("breakdown"):
        data[row["dimension"]].append({"label": row["label"], "n": row["hits"]})
    async with state.pipeline(transaction=False) as pipe:
        pipe.set(key, json.dumps(data), ex=10)
        pipe.lpush("metrics:reports", int(1000 * (time.monotonic() - start)))
        pipe.ltrim("metrics:reports", 0, 999)
        await pipe.execute()
    return data


async def history(site_id):
    result = await sql(
        """SELECT day,sum(views) AS total FROM daily_views
        WHERE site={site:String} AND day > subtractMonths(toDate(now('UTC')),24)
        AND day <= toDate(now('UTC')) GROUP BY day ORDER BY day FORMAT JSONEachRow""",
        param_site=site_id,
        output_format_json_quote_64bit_integers=0,
        max_execution_time=8,
        max_memory_usage=50000000,
    )
    return [
        {"day": row["day"], "views": row["total"]}
        for row in map(json.loads, result.text.splitlines())
    ]
