# Operating SiteKraken

Nginx exposes the loopback port and balances two FastAPI replicas. PostgreSQL holds accounts, memberships, invitations and settings. Stop legacy writers before starting the first backfill. Back up PostgreSQL, ClickHouse, the event queue and .env together.

The browser batches up to 20 events for up to 400 ms within an 8 KB request. Page exit and hiding flush queued events. Feedback and presence are sent separately. A server 202 means accepted, not durably inserted into ClickHouse. Valkey Streams holds up to QUEUE_CAPACITY rows (default 200000, also limited by available memory). A full queue returns 503. The persistent store uses append-only logging with one-second fsync. A sudden outage can lose recent writes. A separate non-persistent Valkey instance holds presence, sessions, shared rate limits, metrics and cached reports.

Workers lease nonoverlapping stream ranges for 90 seconds. They check about once per FLUSH_SECONDS (default 1), take up to BATCH_SIZE rows (default and maximum 10000), and immediately check for more after a full batch. A recovered range retains its ClickHouse insert token. Nonreplicated deduplication is bounded to 10000 recent blocks. This is not an exactly-once guarantee. After three failed attempts the worker quarantines the batch for seven days. Inspect the worker log for the batch ID and fix the cause before replay. Replaying beyond the deduplication window can duplicate rows.

```sh
docker compose up -d --scale api=3 --scale worker=2
docker compose logs --tail 50 worker
docker compose exec worker python -B -m app.replay BATCH_ID
```

ClickHouse materialized views summarize inserted page views into hourly totals with mergeable unique counts and daily page, referrer, country, device and click breakdowns. The migration backfills historical rows once. Charts use UTC calendar days. Feedback, widget usage and journey reports still query raw rows. Reports cache for ten seconds. The API schedules an hourly, single-leader ClickHouse cleanup across raw events and rollups. The default keeps detailed data for 90 days and daily totals for 24 months. Site admins can set a custom period or keep data indefinitely in Admin → General. The installation operator can read /api/metrics with a dashboard bearer session for queue depth, leases, quarantined batches, inserted and rejected counts, Valkey memory and recent API, write and uncached report latency percentiles. /health checks the API's PostgreSQL and Valkey connections. Check ClickHouse, worker progress and the oldest outstanding events separately.

The collector limits each site to 10000 requests or event units per rolling ten seconds. Feedback permits five submissions per source per site and 60 per site per minute. Registration, login, join and invite creation each allow 12 attempts per source per minute. Limits use hashed source addresses. Shared proxies can combine visitors. Nginx limits MCP requests separately.

## Custom service names

When deploying outside Docker Compose, set `DB_HOST` for ClickHouse, `PG_HOST` for PostgreSQL, `QUEUE_HOST` and `STATE_HOST` for the two Valkey services, and `API_HOST` for the MCP connection to FastAPI.
