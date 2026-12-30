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


async def site(key):
    cache = "config:" + key
    value = await state.get(cache)
    if not value:
        value = await pool.fetchval("SELECT config FROM sites WHERE id=$1", key)
        if not value:
            return {}
        await state.set(cache, value, ex=60, nx=True)
    return json.loads(value)


async def sql(query, body=b"", **params):
    result = await client.post(
        "/", params={"query": query, "wait_end_of_query": 1, **params}, content=body
    )
    result.raise_for_status()
    return result


recent = """WHERE site={site:String} AND ts >= toStartOfDay(now('UTC')) - INTERVAL {back:UInt16} DAY"""
widget_counts = (
    "SELECT kind,target AS label,count() n FROM events "
    + recent
    + " AND kind IN ('accessibility','feedback_widget','consent','enabled','disabled','retained')"
)
journey_actions = (
    "SELECT kind,path,target,section,count() n,round(avg(depth)) depth FROM events "
    + recent
    + " AND journey!='' AND kind IN ('button','link','section','scroll')"
    " GROUP BY kind,path,target,section ORDER BY n DESC LIMIT 20 BY kind"
)
journey_pages = (
    "SELECT journey,seq,path FROM events "
    + recent
    + " AND journey!='' AND kind='page' ORDER BY ts DESC,seq DESC LIMIT 5000"
)


async def report_rows(site, days, query, **params):
    result = await sql(
        query + " FORMAT JSONEachRow",
        param_site=site,
        param_back=days - 1,
        output_format_json_quote_64bit_integers=0,
        max_execution_time=8,
        max_memory_usage=250000000,
        **params,
    )
    return [json.loads(line) for line in result.text.splitlines()]


async def report(site_id, days, feedback=False):
    journeys = feedback and (await site(site_id)).get("journeys", False)
    key = f"report:v10:{int(journeys)}:{site_id}:{days}:{int(feedback)}:{datetime.now(UTC).date()}"
    if cached := await state.get(key):
        return json.loads(cached)
    start = time.monotonic()
    where = recent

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
        queries["widgets"] = widget_counts + " GROUP BY kind,target ORDER BY n DESC,target"
        queries["feedback"] = (
            "SELECT ts,message,rating,greatest(events.rating_min,1) AS rating_min,rating_scale,path FROM events "
            + where
            + " AND kind='feedback' ORDER BY ts DESC LIMIT 50"
        )
    if journeys:
        queries["actions"] = journey_actions
        queries["path_pages"] = journey_pages
        queries["steps"] = (
            "SELECT journey,ts,seq,path,kind,target,destination,section,depth FROM events "
            + where
            + " AND journey!='' ORDER BY ts DESC,seq DESC LIMIT 500"
        )
    data = dict(
        zip(queries, await asyncio.gather(*(report_rows(site_id, days, q) for q in queries.values())))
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


async def click_report(site, days, kind, path, label, destination, group_by, limit):
    dimensions = {
        "control": ("path", "target", "destination"),
        "label": ("target",),
        "path": ("path",),
        "destination": ("destination",),
        "day": ("day",),
    }[group_by]
    columns = ", ".join(dimensions)
    select = "toDate(ts) AS day" if group_by == "day" else columns
    rows = await report_rows(
        site, days,
        f"""SELECT kind,{select},sum(n) AS hits,
                sum(sum(n)) OVER (PARTITION BY kind) AS total_hits
            FROM click_counts {recent}
              AND ({{kind:String}}='' OR kind={{kind:String}})
              AND ({{path:String}}='' OR path={{path:String}})
              AND ({{label:String}}='' OR target={{label:String}})
              AND ({{destination:String}}='' OR destination={{destination:String}})
            GROUP BY kind,{columns} ORDER BY hits DESC,kind,{columns}
            LIMIT {{limit:UInt16}} BY kind""",
        param_kind=kind, param_path=path, param_label=label, param_destination=destination,
        param_limit=limit,
    )
    totals = {"button": 0, "link": 0}
    for row in rows:
        totals[row["kind"]] = row.pop("total_hits")
    return {"totals": totals, "rows": rows}


async def consent_report(site, days):
    daily = await report_rows(
        site, days,
        "SELECT toDate(ts) day,countIf(target='Allowed') approvals,"
        " countIf(target='Declined') historical_declines FROM events "
        + recent
        + " AND kind='consent' GROUP BY day ORDER BY day",
    )
    return {
        "approvals": sum(row["approvals"] for row in daily),
        "historical_declines": sum(row["historical_declines"] for row in daily),
        "decline_tracking_enabled": False,
        "daily": daily,
    }


async def accessibility_report(site, days):
    rows = await report_rows(
        site, days, widget_counts
        + " AND kind IN ('accessibility','enabled','disabled','retained')"
        " GROUP BY kind,target ORDER BY n DESC,target",
    )
    return {"interactions": rows}


async def feedback_report(site, days):
    ratings, interactions = await asyncio.gather(
        report_rows(
            site, days,
            "SELECT rating,greatest(events.rating_min,1) AS rating_min,rating_scale,count() n FROM events "
            + recent
            + " AND kind='feedback' GROUP BY rating,rating_min,rating_scale ORDER BY rating_scale,rating_min,rating",
        ),
        report_rows(
            site, days, widget_counts + " AND kind='feedback_widget' GROUP BY kind,target ORDER BY n DESC,target",
        ),
    )
    return {
        "submissions": sum(row["n"] for row in ratings),
        "unrated": sum(row["n"] for row in ratings if not row["rating"]),
        "ratings": [row for row in ratings if row["rating"]],
        "interactions": interactions,
    }


async def journeys_report(site, days, limit):
    actions, pages = await asyncio.gather(
        report_rows(site, days, journey_actions),
        report_rows(site, days, journey_pages),
    )
    flow = path_flow(pages)
    links = flow["links"]
    flow["available_links"] = len(links)
    flow["links"] = sorted(links, key=lambda row: -row["count"])[:limit]
    return {"actions": actions, "path_flow": flow, "sampled_page_steps": len(pages)}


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
