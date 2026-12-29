# Maintainer guide

Run commands from the repository root.

## Build the admin dashboard

The React source is in `admin/`. The production bundle and notices ship in `app/static/`. After editing the React source or imported helpers, run `npm ci` and `npm run build`, then rebuild the Docker image. The public demo uses the same React reports with local sample data. The marketing pages and embedded widgets run without React.

## GitHub Pages

In **Settings → Pages → Build and deployment**, select **GitHub Actions**. Push to `main` or run **Actions → Publish SiteKraken website → Run workflow**. The [workflow](../.github/workflows/pages.yml) deploys the allowlisted static export. No server credentials or custom secrets are required.

- [Marketing](https://sitekraken.github.io/sitekraken/)
- [Docs](https://sitekraken.github.io/sitekraken/docs/)
- [Sample dashboard](https://sitekraken.github.io/sitekraken/demo/)

Pages serves static files. Run the backend and private dashboard separately with Docker. The root index.html is a tracker test fixture and is excluded from the Pages artifact. Publishing the repository makes tracked source files public.

## Publish the marketing site

Run this command from the repository root with Python 3.10 or later.

```sh
python3 scripts/export_public.py
python3 -m http.server 9000 --bind 127.0.0.1 --directory public-site
```

Visit http://127.0.0.1:9000/. The export includes the landing page, **/demo/**, and **/docs/**. The demo generates sample data locally. The official sitekraken/sitekraken GitHub Pages build adds the tracker from `app.sitekraken.com` to the marketing pages and demo, and updates the privacy notice. Local exports and forks omit this tracker. Publish only `public-site/` or `sitekraken-public.zip` at a domain root. Use a subdomain such as `demo.example.org` to link from an existing site. Never publish the repository root or .env.

| Host | Deployment |
| --- | --- |
| Render Static Site | Connect the repo, build with `python3 scripts/export_public.py`, publish `public-site` |
| Cloudflare Pages | Direct Upload the generated ZIP |

## Verification

With Chrome and Playwright installed, run `python3 scripts/export_public.py` followed by `node tests/public.cjs` to check the standalone site, report explanations and mobile layout. Run `node tests/setup.cjs` against the isolated skbench stack below to verify both new-site wizard paths. Run `node tests/reports.cjs` for the report switcher.

Use a fresh, isolated skbench project and data volumes. Keep the test owner password for repeat runs against these volumes. The integration and recovery scripts create synthetic data. Run tests from the repository root with Node.js and Docker.

```sh
export SITE_PORT=18140
export REGISTRATION_KEY="$(openssl rand -hex 32)"
export TEST_OWNER_PASSWORD="$(openssl rand -hex 32)"
docker compose -p skbench up -d --build --wait --scale worker=2
sh tests/run.sh
node tests/load.mjs 500 16
node tests/load.mjs 1000 16 100 2 10
docker compose -p skbench stop worker
docker compose -p skbench exec -T -e SKBENCH=yes api python -B - < tests/recovery.py
docker compose -p skbench start worker
docker compose -p skbench down
unset SITE_PORT REGISTRATION_KEY TEST_OWNER_PASSWORD
```

The load test accepts positional arguments in this order.

```text
node tests/load.mjs REQUESTS CONCURRENCY REQUESTS_PER_SECOND SITES EVENTS_PER_REQUEST
```

Defaults are 500 requests, 16 concurrent clients, unpaced (0), one site and ten events per request. Each run creates fresh synthetic sites and an account. The second example schedules 100 requests per second across two sites for about ten seconds. For a 60-second run at the same rate use `node tests/load.mjs 6000 16 100 2 10`. Use a batch size of 1 to simulate one event per POST. Respect the per-site rolling limit of 10,000 event units per ten seconds. HTTP 429 indicates throttling, 503 indicates a full queue or service outage. The script exits nonzero for rejected requests or mismatched totals.

The client reports request latency and accepted throughput, then polls ClickHouse until raw page views and materialized totals match accepted events. Each view contributes four dimension entries. Processing time includes Docker polling overhead and is an upper bound on completion. The script then checks each site's dashboard reports. During a run use `docker compose -p skbench logs -f worker`, `docker stats` or `docker compose -p skbench exec -T queue valkey-cli XLEN events` to monitor processing. The queue length includes leased rows. Compare the same workload with different worker counts and watch for sustained backlog. Burst results do not establish sustained capacity. These tests generate page views only. They do not simulate live pulses or mixed browsing and reporting traffic.

Interactive browser checks should include sign-in, refresh, origin restrictions, banner choices, scrollable dialogs, invitations and widget interactions.

For click and banner checks, run `node tests/clicks.cjs` with Playwright installed and Chrome available. Add `--integration` while skbench is running to verify ClickHouse, dashboard rendering and banner configuration persistence. Both modes use a temporary local test page.

Local assets include Lucide icons, a Natural Earth map derived from world-atlas, and time-zone mappings derived from countries-and-timezones. License notices are in app/static.
