# SiteKraken

MIT-licensed, self-hosted website analytics. The administration UI and tracker use local assets. The dashboard has no third-party model integrations.

## Start here

SiteKraken combines FastAPI, ClickHouse and a small browser tracker. Use the dashboard for live activity, traffic, clicks, optional journeys and widget feedback. The project is available under the [MIT license](LICENSE). Third-party assets retain their own notices.

- [Run the analytics stack](#run-locally) on a machine with Docker.
- [Read the installation and self-hosting guide](app/static/docs/index.html) or open [local documentation](http://127.0.0.1:8140/docs/) after startup.
- [Explore the sample dashboard](http://127.0.0.1:8140/demo/) or open the [report glossary](http://127.0.0.1:8140/docs/#reports).

## Admin dashboard

Click **Overview** to choose Feedback, Consent, Accessibility, Journeys or Traffic history. Detailed reports cover up to 90 days. Traffic history keeps 24 months of daily counts by site, with expandable months and previous-year totals. Days without recorded data are omitted from the history endpoint. Older deleted data cannot be recovered.

Consent reports count Allow and Decline actions on the built-in banner from this release onward. Changes count again. Each row contains a site ID, UTC day, event type and choice. External consent managers do not feed this report.

The React source is in `admin/`. The production bundle and notices ship in `app/static/`. After editing the React source or imported helpers, run `npm ci` and `npm run build`, then rebuild the Docker image. The embedded script, widgets and standalone public site run without React.

### Upgrade existing installations

Back up the databases. Pause all writers before the first history backfill. The API can still queue events within configured limits. For a single Compose installation run these commands.

```sh
docker compose build
docker compose stop worker
docker compose up -d --no-build --wait
```

The migration seeds daily totals from available hourly counts and creates a materialized view for incoming page views. On other platforms pause workers before migration and resume after success.

## GitHub Pages

In **Settings → Pages → Build and deployment**, select **GitHub Actions**. Push to `main` or run **Actions → Publish SiteKraken website → Run workflow**. The [workflow](.github/workflows/pages.yml) deploys the allowlisted static export. No server credentials or custom secrets are required.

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

Visit http://127.0.0.1:9000/. The export includes the landing page, **/demo/** and **/docs/**. The demo generates sample data locally. It has no accounts or analytics API credentials. Publish only `public-site/` or `sitekraken-public.zip` at a domain root. Use a subdomain such as `demo.example.org` to link from an existing site. Never publish the repository root or .env.

| Host | Deployment |
| --- | --- |
| Render Static Site | Connect the repo, build with `python3 scripts/export_public.py`, publish `public-site` |
| Cloudflare Pages | Direct Upload the generated ZIP |
| DigitalOcean or Hetzner | Run Compose on an Ubuntu VM for live analytics. Keep the console private |
| Render private services | Deploy databases, two Valkey services, migrations, API, worker and gateway separately |

See the [hosting walkthrough](http://127.0.0.1:9000/docs/#hosting) on the preview server for service settings, disk mounts and public proxy paths. The full stack defaults to Compose hostnames. Override DB_HOST, PG_HOST, QUEUE_HOST, STATE_HOST and API_HOST for a private network with different DNS names.

## Run locally

Install Docker Compose and OpenSSL. In the project directory run the following.

```sh
sh setup.sh  # new installations only, refuses to overwrite .env
docker compose up -d --build
docker compose ps
```

Open http://127.0.0.1:8140. The public preview shows sample data. Register with an email address and a password of at least 12 characters. Passwords are hashed using Argon2id. Sessions use temporary bearer tokens stored in sessionStorage and expire after 12 hours, sign-out or a restart of the temporary Valkey store.

- **New website** — choose **Add website**, enter a name and allowed origins, then continue through Privacy and Modules or choose **Skip to review**. Confirm with **Create website** and copy the generated script. Blank origins block tracking. The selected site's Settings page is at /settings.
- **Team** — an admin creates a link for an email address and chooses Admin or Viewer. Share the link privately. No mail service is configured. Only the matching account can redeem the link, once, within seven days. Links can be revoked. Admins can change another member's role or remove them. Viewers can read reports, including feedback and visitor journeys. They cannot manage the site's settings, install script or members. Each account can create its own websites.
- **Allowed origins** — enter one exact origin per line, including scheme and port. List both https://example.org and https://www.example.org if needed. An empty list rejects collection. localhost and 127.0.0.1 are different origins. Origin checks constrain browsers. A custom client can forge headers and data.

To run the included test page, start `docker compose --profile preview up -d preview`. Add http://127.0.0.1:8141 as an allowed origin and put the selected site's script tag in the root index.html. Visit http://127.0.0.1:8141. The preview mounts only index.html. Avoid serving the repository root as a public directory, especially .env.

## Tracking and privacy

Each page load, including a refresh, counts as a view. For SPA route changes dispatch `window.dispatchEvent(new Event("sitekraken:view"))` once after rendering the new page. Distinct pages counts unique paths. Cookie visitors estimates distinct visitor cookies across the selected period. No cookie means no contribution to that visitor count.

- Automatic events include UTC time, path, referrer hostname, width category and country estimated from time zone. Raw IP addresses, query strings, fragments and user agents are excluded from analytics rows. Some identifiers are masked, but paths, control IDs and feedback can contain personal data. Avoid sensitive routes. Configure your site's notices, legal basis and consent policy for your jurisdiction.
- Page views and temporary presence can start before a banner choice. The banner manages SiteKraken only. Customize the heading, message and both button labels in Settings → Cookie banner. Empty fields use the default text. Reset text restores the defaults when saved. Editing copy does not invalidate existing choices. Cookie tracking defaults off. With cookies on and the banner off, recognition starts immediately. With both on, no new tracker cookies are set until interaction. Decline remembers the choice and removes the ID. The preference and ID expire after 90 days. The banner is the only built-in consent UI. To reopen it from your own privacy page, dispatch `window.dispatchEvent(new Event("sitekraken:consent"))` after the tracker loads. Disabling tracking doesn't delete older cookies on remote browsers. Global Privacy Control and Do Not Track suppress automatic analytics. Feedback can still be submitted explicitly.
- Visible tabs send a random, in-memory presence ID about every 40–45 seconds, or every 60 seconds in data saver mode. Hidden tabs stop sending updates. Page exit sends a leave signal. A tab expires after 90 seconds without a pulse. The dashboard refreshes presence on return and every 10 seconds. Multiple tabs can count separately.
- **Journeys** default off. Enabling Track visitor journeys starts collection on tracker load without a separate prompt. When SiteKraken’s own 90-day cookie and banner are both enabled, the single Allow choice also gates journeys and click events. Journeys use a tab-scoped sessionStorage ID and sequence number. The report shows up to ten journeys from the latest 500 steps. Scroll depth includes the first screen. A section impression indicates visibility, not attention.
- **External consent managers** must explicitly govern when SiteKraken runs. Disable the built-in banner and inject the script only after the necessary consent. On withdrawal stop loading the script and reload the page without it. Where necessary clear stored SiteKraken IDs and preferences. The tracker does not detect an unrelated banner or infer consent from its presence. If analytics is withheld, any accessibility or feedback widgets bundled into that same script are also withheld.
- **Link and button clicks** default on. Disable in Settings → Privacy. Without journeys these clicks have no visitor or journey ID. The report shows the 50 most frequent combinations per type with source path, label, HTTP(S) destination and count. Queries, fragments, credentials, non-web destinations and some likely identifiers are excluded. Other sensitive path segments may remain. Old clicks cannot acquire missing historical URLs. Enable journeys for section, order and scroll context.
- Native links, buttons, button/submit/image inputs and elements with a link or button role are detected. Use data-sk-click for other controls. For JavaScript navigation supply data-sk-url because the tracker cannot infer a destination from a generic button. Relative destinations resolve using the document base. Labels come from data-sk-label or id, never arbitrary text or input values. Use static labels of up to 64 ASCII letters, numbers, spaces, underscores, periods or hyphens. Controls with missing or invalid labels appear as Unlabeled. Wrap sensitive controls with data-sk-ignore to exclude their clicks and section impressions. This does not suppress page views.
- **Widgets** support independent button colors, white labeling and custom PNG, JPEG or WebP icons up to 2 MB. Uploads are resized to 96px PNGs in the browser. The accessibility button defaults to the bottom left and can move to the bottom right. The feedback tab can be placed independently on either edge. Under Settings → Feedback choose a scale from 1–2 through 1–10. The default is 1–5. Each response retains its original scale. Reload the site to see changes. Test the 15 accessibility controls against your own styling and continue accessibility testing of the underlying site.
- When widgets are enabled, predefined interaction counts include opens and closes, option toggle clicks, resets, options active on panel close, rating clicks, send attempts and successes. Widget event rows retain only site, UTC day, action and predefined label. Counts measure interactions, not unique people. They are separate from journeys and from the actual feedback submission, which includes time, path, message and optional rating. The latest 50 messages appear for the selected period.

```html
<section data-sk-section="Pricing">
  <a href="/plans" data-sk-label="See plans">Pricing</a>
  <button data-sk-label="Start trial" data-sk-url="/trial">Try it</button>
  <!-- For existing custom controls, supply data-sk-click="link" or "button". -->
</section>
```

## Architecture and operations

Nginx exposes the loopback port and balances two FastAPI replicas. PostgreSQL holds accounts, memberships, invitations and settings. Stop legacy writers before starting the first backfill. Back up PostgreSQL, ClickHouse, the event queue and .env together.

The browser batches up to 20 events for up to 400 ms within an 8 KB request. Page exit and hiding flush queued events. Feedback and presence are sent separately. A server 202 means accepted, not durably inserted into ClickHouse. Valkey Streams holds up to QUEUE_CAPACITY rows (default 200000, also limited by available memory). A full queue returns 503. The persistent store uses append-only logging with one-second fsync. A sudden outage can lose recent writes. A separate non-persistent Valkey instance holds presence, sessions, shared rate limits, metrics and cached reports.

Workers lease nonoverlapping stream ranges for 90 seconds. They check about once per FLUSH_SECONDS (default 1), take up to BATCH_SIZE rows (default and maximum 10000), and immediately check for more after a full batch. A recovered range retains its ClickHouse insert token. Nonreplicated deduplication is bounded to 10000 recent blocks. This is not an exactly-once guarantee. After three failed attempts the worker quarantines the batch for seven days. Inspect the worker log for the batch ID and fix the cause before replay. Replaying beyond the deduplication window can duplicate rows.

```sh
docker compose up -d --scale api=3 --scale worker=2
docker compose logs --tail 50 worker
docker compose exec worker python -B -m app.replay BATCH_ID
```

ClickHouse materialized views summarize inserted page views into hourly totals with mergeable unique counts and daily page, referrer, country, device and click breakdowns. The migration backfills historical rows once. Charts use UTC calendar days. Feedback, widget usage and journey reports still query raw rows. Reports cache for ten seconds. Detailed data expires during background merges after 90 days. Daily page-view totals expire after 24 months. The installation operator can read /api/metrics with a dashboard bearer session for queue depth, leases, quarantined batches, inserted and rejected counts, Valkey memory and recent API, write and uncached report latency percentiles. /health checks the API's PostgreSQL and Valkey connections. Check ClickHouse, worker progress and the oldest outstanding events separately.

The collector limits each site to 10000 requests or event units per rolling ten seconds. Feedback permits five submissions per source per site and 60 per site per minute. Registration, login, join and invite creation each allow 12 attempts per source per minute. Limits use hashed source addresses. Shared proxies can combine visitors. Nginx limits MCP requests separately.

## MCP

MCP runs as an independent container with no direct database credentials. Use the Streamable HTTP endpoint http://127.0.0.1:8140/bridge/mcp with the header `Authorization: Bearer <MCP_TOKEN>` using the value from .env. Only enable MCP on sites intended to be visible to the shared installation token. Use websites to list sites, analytics for up to 90 days of aggregate reports, and traffic_history for 24 months of daily views. No feedback, journeys or settings writes are exposed. Keep the token with trusted operators. Restrict /bridge/ at your perimeter.

## Deployment limits

This Compose installation scales the API and workers on one host. It does not provide database replication, automatic failover or off-host backups. Before internet exposure configure TLS, trusted hosts, proxy limits, registration controls, backup and recovery and a private administrative perimeter. Registration is open to anyone reaching the console. Email delivery, email verification and self-service password resets are not included. Keep logs free of credentials and visitor identifiers. Use the public HTTPS dashboard origin to generate the production script. Allow it under script-src, connect-src and img-src. The widget styles require inline style permissions.

## Verification

With Chrome and Playwright installed, run `python3 scripts/export_public.py` followed by `node tests/public.cjs` to check the standalone site, report explanations and mobile layout. Run `node tests/setup.cjs` against the isolated skbench stack below to verify both new-site wizard paths. Run `node tests/reports.cjs` for the report switcher.

Use a separate Compose project and data volumes. The integration and recovery scripts create synthetic data. Run tests from the repository root with Node.js and Docker.

```sh
export SITE_PORT=18140
docker compose -p skbench up -d --build --wait --scale worker=2
sh tests/run.sh
node tests/load.mjs 500 16
node tests/load.mjs 1000 16 100 2 10
docker compose -p skbench stop worker
docker compose -p skbench exec -T -e SKBENCH=yes api python -B - < tests/recovery.py
docker compose -p skbench start worker
docker compose -p skbench down
unset SITE_PORT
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
