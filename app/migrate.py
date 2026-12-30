"""Run once before starting writers. Existing raw events remain untouched."""

import asyncio
import os

from . import retention, store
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
        CREATE TABLE IF NOT EXISTS audit_events (
            id bigserial PRIMARY KEY,
            created timestamptz NOT NULL DEFAULT now(),
            action text NOT NULL,
            actor bigint REFERENCES accounts(id) ON DELETE SET NULL,
            site text REFERENCES sites(id),
            target text,
            details jsonb NOT NULL
        );
        CREATE INDEX IF NOT EXISTS audit_events_by_site ON audit_events(site, id DESC);
        ALTER TABLE server_settings DROP COLUMN IF EXISTS public_registration;
        CREATE TABLE IF NOT EXISTS mcp_clients (
            id text PRIMARY KEY, config jsonb NOT NULL,
            expires timestamptz NOT NULL DEFAULT now()+interval '180 days'
        );
        CREATE TABLE IF NOT EXISTS mcp_grants (
            id bigserial PRIMARY KEY, client text NOT NULL REFERENCES mcp_clients(id) ON DELETE CASCADE,
            site text NOT NULL, account bigint NOT NULL, audience text NOT NULL,
            access_digest text UNIQUE NOT NULL, refresh_digest text UNIQUE NOT NULL,
            created timestamptz NOT NULL DEFAULT now(),
            access_until timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
            refresh_until timestamptz NOT NULL DEFAULT now()+interval '30 days',
            UNIQUE(client,site,account),
            FOREIGN KEY(site,account) REFERENCES members(site,account) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS mcp_clients_expiry ON mcp_clients(expires);
        CREATE TABLE IF NOT EXISTS mcp_used_refresh (
            digest text PRIMARY KEY,
            grant_id bigint NOT NULL REFERENCES mcp_grants(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS mcp_used_refresh_by_grant ON mcp_used_refresh(grant_id);
        INSERT INTO server_settings DEFAULT VALUES ON CONFLICT DO NOTHING;
        DROP TABLE IF EXISTS bootstrap;
        DELETE FROM invites WHERE expires<=now();
        """)
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='mcp-grant-sites-v1'"):
            await db.execute("""
                ALTER TABLE mcp_grants ADD UNIQUE(id, account);
                CREATE TABLE mcp_grant_sites (
                    grant_id bigint NOT NULL, site text NOT NULL, account bigint NOT NULL,
                    PRIMARY KEY(grant_id, site),
                    FOREIGN KEY(grant_id, account) REFERENCES mcp_grants(id, account) ON DELETE CASCADE,
                    FOREIGN KEY(site, account) REFERENCES members(site, account) ON DELETE CASCADE
                );
                CREATE INDEX mcp_grant_sites_by_member ON mcp_grant_sites(site, account);
                INSERT INTO mcp_grant_sites(grant_id, site, account)
                    SELECT id, site, account FROM mcp_grants;
                ALTER TABLE mcp_grants DROP COLUMN site;
                INSERT INTO migrations VALUES('mcp-grant-sites-v1');
            """)
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='widget-brand-links-v1'"):
            for brand, link in (
                ("brand", "brand_url"),
                ("accessibility_brand", "accessibility_brand_url"),
            ):
                await db.execute(
                    """UPDATE sites SET config=jsonb_set(config,ARRAY[$2::text],to_jsonb($3::text))
                       WHERE btrim(coalesce(config->>$1::text,'SiteKraken'))='SiteKraken'
                         AND coalesce(config->>$2::text,'')=''""",
                    brand, link, "https://sitekraken.com",
                )
            await db.execute("INSERT INTO migrations VALUES('widget-brand-links-v1')")
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='feedback-minimum-choices-v1'"):
            await db.execute("""
                UPDATE sites SET config=jsonb_set(config,'{rating_scale}','3')
                WHERE config->>'rating_scale'='2'
                  AND coalesce(config->>'rating_enabled','true')='true';
                INSERT INTO migrations VALUES('feedback-minimum-choices-v1');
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
""")
        await sql(
            "ALTER TABLE events MODIFY SETTING non_replicated_deduplication_window=10000"
        )
        await sql("""ALTER TABLE events
          ADD COLUMN IF NOT EXISTS rating_scale UInt8 DEFAULT 5,
          ADD COLUMN IF NOT EXISTS rating_min UInt8 DEFAULT 1,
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
                SETTINGS non_replicated_deduplication_window=10000""")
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
                SETTINGS non_replicated_deduplication_window=10000""")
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
                ORDER BY (site,day)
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
        if not await db.fetchval("SELECT 1 FROM migrations WHERE id='site-retention-v1'"):
            for table in retention.tables:
                result = await sql(
                    """SELECT count() FROM system.tables WHERE database=currentDatabase()
                       AND name={table:String} AND position(create_table_query,'TTL')>0""",
                    param_table=table,
                )
                if int(result.text):
                    await sql(f"ALTER TABLE {table} REMOVE TTL")
            await db.execute("INSERT INTO migrations VALUES('site-retention-v1')")

    await store.close()


if __name__ == "__main__":
    asyncio.run(migrate())
