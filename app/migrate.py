"""Run once before starting writers. Existing raw events remain untouched."""

import asyncio
import os

from . import store
from .store import sql

TABLES = {
    "hourly": (
        """n SimpleAggregateFunction(sum, UInt64),
 visitors AggregateFunction(uniq,String), pages AggregateFunction(uniq,String),
 countries AggregateFunction(uniq,String)""",
        "site,ts",
        """SELECT site, toStartOfHour(ts) bucket,count() n,uniqStateIf(visitor,visitor!='') visitors,
 uniqState(path) pages,uniqStateIf(toString(country),country!='Unknown') countries
 FROM events WHERE kind='view' GROUP BY site,bucket""",
    ),
    "breakdown": (
        """dimension LowCardinality(String), label String, n SimpleAggregateFunction(sum, UInt64)""",
        "site,ts,dimension,label",
        """SELECT site,toStartOfDay(ts) bucket, pair.1 dimension,pair.2 label,count() n
 FROM events ARRAY JOIN [('path',path),('country',toString(country)),('ref',ref),('device',toString(device))] AS pair
 WHERE kind='view' GROUP BY site,bucket,dimension,label""",
    ),
}


async def migrate():
    await store.connect()
    async with store.pool.acquire() as db, db.transaction():
        await db.execute("SELECT pg_advisory_xact_lock(8140)")
        await db.execute("""CREATE TABLE IF NOT EXISTS sites(id text PRIMARY KEY,config jsonb NOT NULL,created timestamptz DEFAULT now());
            CREATE TABLE IF NOT EXISTS migrations(id text PRIMARY KEY)""")
        await db.execute("""
        CREATE TABLE IF NOT EXISTS accounts(id bigserial PRIMARY KEY,email text UNIQUE NOT NULL,password_hash text NOT NULL,operator boolean DEFAULT false);
        ALTER TABLE accounts
            ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS avatar text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'light' CHECK(theme IN ('light','dark'));
        CREATE TABLE IF NOT EXISTS members(site text REFERENCES sites(id),account bigint REFERENCES accounts(id),role text NOT NULL CHECK(role IN ('admin','viewer')),PRIMARY KEY(site,account));
        CREATE INDEX IF NOT EXISTS by_account ON members(account);
        CREATE TABLE IF NOT EXISTS invites(site text REFERENCES sites(id),email text,role text NOT NULL,digest text UNIQUE NOT NULL,expires timestamptz NOT NULL,issuer bigint REFERENCES accounts(id),PRIMARY KEY(site,email));
        CREATE TABLE IF NOT EXISTS server_settings(
            singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
            owner bigint REFERENCES accounts(id));
        ALTER TABLE server_settings DROP COLUMN IF EXISTS public_registration;
        ALTER TABLE server_settings ADD COLUMN IF NOT EXISTS mcp_oauth jsonb;
        INSERT INTO server_settings DEFAULT VALUES ON CONFLICT DO NOTHING;
        DROP TABLE IF EXISTS bootstrap;
        DELETE FROM invites WHERE expires<=now();
        """)
        # Existing accounts predate server ownership. Never infer it from signup order.
        if email := os.getenv("OWNER_EMAIL", "").strip().lower():
            await db.execute(
                """UPDATE server_settings SET owner=a.id FROM accounts a
                   WHERE owner IS NULL AND a.email=$1""",
                email,
            )
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='alert-colors-v2'"):
            for field, old, new in (
                ("alert_info_color", "#164780", "#182641"),
                ("alert_color", "#182641", "#a12626"),
            ):
                await db.execute(
                    """UPDATE sites SET config=jsonb_set(config,ARRAY[$1::text],to_jsonb($3::text))
                       WHERE lower(config->>$1::text)=$2""",
                    field,
                    old,
                    new,
                )
            await db.execute("INSERT INTO migrations VALUES('alert-colors-v2')")
        await sql("""CREATE TABLE IF NOT EXISTS events (
            site String, ts DateTime('UTC'), kind LowCardinality(String),
            path String, ref String, device LowCardinality(String),
            country LowCardinality(String), visitor String, message String, rating UInt8
        ) ENGINE=MergeTree PARTITION BY toYYYYMM(ts) ORDER BY (site,ts)
        TTL ts + INTERVAL 90 DAY DELETE""")
        await sql(
            "ALTER TABLE events MODIFY SETTING non_replicated_deduplication_window=10000"
        )
        await sql("""ALTER TABLE events
          ADD COLUMN IF NOT EXISTS rating_scale UInt8 DEFAULT 5,
          ADD COLUMN IF NOT EXISTS journey String,
          ADD COLUMN IF NOT EXISTS seq UInt32,
          ADD COLUMN IF NOT EXISTS target String,
          ADD COLUMN IF NOT EXISTS destination String,
          ADD COLUMN IF NOT EXISTS section String,
          ADD COLUMN IF NOT EXISTS depth UInt8""")
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='rollups-v1'"):
            for name, (fields, sort, query) in TABLES.items():
                await sql(f"""CREATE TABLE IF NOT EXISTS {name} (site String, ts DateTime('UTC'),{fields})
                ENGINE=AggregatingMergeTree PARTITION BY toYYYYMM(ts) ORDER BY ({sort})
                TTL ts + INTERVAL 90 DAY DELETE SETTINGS non_replicated_deduplication_window=10000""")
                # Only derived tables are rebuilt if initial backfill was interrupted.
                await sql(f"TRUNCATE TABLE {name}")
                select = (
                    f"SELECT site,bucket AS ts,* EXCEPT(site,bucket) FROM ({query})"
                )
                await sql(f"INSERT INTO {name} " + select, insert_deduplicate=0)
                await sql(
                    f"CREATE MATERIALIZED VIEW IF NOT EXISTS {name}_mv TO {name} AS "
                    + select
                )
            await db.execute("INSERT INTO migrations VALUES('rollups-v1')")
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='clicks-v1'"):
            await sql("""CREATE TABLE IF NOT EXISTS click_counts (
                site String, ts DateTime('UTC'), kind LowCardinality(String),
                path String, target String, destination String, n SimpleAggregateFunction(sum, UInt64)
                ) ENGINE=AggregatingMergeTree PARTITION BY toYYYYMM(ts)
                ORDER BY (site,ts,kind,path,target,destination)
                TTL ts + INTERVAL 90 DAY DELETE SETTINGS non_replicated_deduplication_window=10000""")
            query = """SELECT site,bucket AS ts,kind,path,target,destination,n FROM (
                SELECT site,toStartOfDay(ts) AS bucket,kind,path,target,destination,count() n
                FROM events WHERE kind IN ('button','link')
                GROUP BY site,bucket,kind,path,target,destination)"""
            await sql("TRUNCATE TABLE click_counts")
            await sql("INSERT INTO click_counts " + query, insert_deduplicate=0)
            await sql(
                "CREATE MATERIALIZED VIEW IF NOT EXISTS clicks_mv TO click_counts AS "
                + query
            )
            await db.execute("INSERT INTO migrations VALUES('clicks-v1')")
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='daily-views-v1'"):
            # Writers must be paused during the first backfill.
            await sql("""CREATE TABLE IF NOT EXISTS daily_views (
                site String, day Date, views UInt64
                ) ENGINE=SummingMergeTree PARTITION BY toYYYYMM(day)
                ORDER BY (site,day) TTL day + INTERVAL 24 MONTH DELETE
                SETTINGS non_replicated_deduplication_window=10000""")
            await sql("TRUNCATE TABLE daily_views")
            await sql(
                """INSERT INTO daily_views
                SELECT site,toDate(ts),sum(n) FROM hourly GROUP BY site,toDate(ts)""",
                insert_deduplicate=0,
            )
            await sql("""CREATE MATERIALIZED VIEW IF NOT EXISTS daily_views_mv TO daily_views AS
                SELECT site,toDate(ts) AS day,count() AS views FROM events
                WHERE kind='view' GROUP BY site,day""")
            await db.execute("INSERT INTO migrations VALUES('daily-views-v1')")
    await store.close()


if __name__ == "__main__":
    asyncio.run(migrate())
