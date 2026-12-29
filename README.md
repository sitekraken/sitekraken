# SiteKraken

[![License MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Self-host with Docker](https://img.shields.io/badge/self--host-Docker-2496ED?logo=docker&logoColor=white)](#choose-a-deployment)
[![FastAPI backend](https://img.shields.io/badge/backend-FastAPI-009688?logo=fastapi&logoColor=white)](app/main.py)
[![ClickHouse analytics](https://img.shields.io/badge/analytics-ClickHouse-FFCC01?logo=clickhouse&logoColor=black)](compose.yaml)
[![React dashboard](https://img.shields.io/badge/dashboard-React-087EA4?logo=react&logoColor=white)](admin/)
[![GitHub Pages deployment](https://github.com/sitekraken/sitekraken/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/sitekraken/sitekraken/actions/workflows/pages.yml)

SiteKraken provides **self-hosted web analytics and visitor tools**. Use privacy-first analytics to see where visitors get stuck, collect feedback to understand why, and offer accessibility controls that make your site easier to use.

Cookies are off by default. Connect an AI assistant through MCP to ask about traffic, clicks, consent, feedback ratings, accessibility, and visitor journeys.

## Choose a deployment

| Option | Best for |
| --- | --- |
| [Docker Compose](#1-start-sitekraken) | A server where you can manage and scale services separately |
| [Standalone](docs/standalone.md) | One Docker container or one paid Render web service with a persistent disk |

Both options run the same application. Standalone users can skip the Compose steps below and follow the [standalone guide](docs/standalone.md).

## 1. Start SiteKraken

Install Git, Docker with the Compose plugin, and OpenSSL. Docker runs the app and its databases. The dashboard is already built.

For a new installation, run these commands in a terminal.

```sh
git clone https://github.com/sitekraken/sitekraken.git
cd sitekraken
sh setup.sh
docker compose up -d --build --wait
```

Already downloaded the project? Start in the project folder and skip the first two commands.

**Keep your `.env` file private.** The setup script creates it with passwords and access tokens. Run the script only once. Back up this file along with your data.

Open [SiteKraken](http://127.0.0.1:8140/). The first visit shows **Create owner account**. Enter the `REGISTRATION_KEY` from your private `.env` file, your email and a password of at least 12 characters. Only the first account uses this key. If you already have an empty database and an older `.env`, generate a key with `openssl rand -hex 32` and set `REGISTRATION_KEY` before starting the API.

The dashboard is available only on the machine running Docker. If you installed it on a remote server, run this on your computer and leave the terminal open. Replace `USER` and `HOST` with your SSH username and server address.

```sh
ssh -N -L 8140:127.0.0.1:8140 USER@HOST
```

After setup, signed-out visitors see a sign-in page. The [sample dashboard](http://127.0.0.1:8140/demo/) stays separate and uses simulated data.

## 2. Add your website

1. The setup wizard opens automatically after owner registration. Enter your site name. For additional sites, select **+ Add website** in the website menu.
2. Enter one allowed origin per line. An origin is the part of the address before the page path, including the port if present.
3. Choose **Continue** to adjust privacy and optional tools, or **Skip to review** to keep the defaults.
4. Select **Create website** and copy the script.

For example, if visitors use both versions of your domain, enter both.

```text
https://example.com
https://www.example.com
```

Leave out paths such as `/pricing`. An empty list blocks all tracking. You can edit the list later in **Settings → General**.

## 3. Connect your website

Paste the script once inside the `<head>` of each page you want to track. You can always copy it again from **Install**.

**For a local test**, use the included test page.

1. Add `http://127.0.0.1:8141` to your allowed origins and save.
2. Replace the existing tracker script in the project's [index.html](index.html) with your own script.
3. Run `docker compose --profile preview up -d preview`.
4. Open the [test page](http://127.0.0.1:8141/) and keep the tab visible.

**For a live website**, the tracker needs a public HTTPS address. A script pointing to `127.0.0.1` will try to reach each visitor's own computer.

1. Point a hostname such as `analytics.example.com` at your server.
2. Configure a reverse proxy to forward public tracking requests to `http://127.0.0.1:8140`. Use the [hosting guide](http://127.0.0.1:8140/docs/#hosting) for the exact list of public paths.
3. Replace the local address in the copied script with your HTTPS address. Keep the site ID from **Install**.

```html
<script defer src="https://analytics.example.com/tracker.js" data-site="YOUR_SITE_ID"></script>
```

Keep the dashboard, registration, admin API and MCP server private. Registration closes after setup. Invite teammates through **Settings → Team**. Only the owner can add websites. The app does not send verification or password reset emails.

## 4. Check that tracking works

Visit your website, then open the dashboard. **Live viewers** updates every 10 seconds and counts active tabs. Refresh the reports after a few seconds to see page views.

Click **Overview** to switch reports. Detailed reports offer Today and 7-, 30-, and 90-day ranges. **Traffic history** shows daily totals for up to 24 months. Set a per-site storage policy under **Admin → General**.

| If you see this | Check this first |
| --- | --- |
| No visitors | Match the exact website address in allowed origins. `localhost` and `127.0.0.1` are different. |
| No page views | Check whether the browser blocked the script or has Global Privacy Control or Do Not Track enabled. |
| What does Bounce rate mean? | The percentage of visits without 10 seconds of visible time, a second path, a tracked click, or a halfway scroll. It uses tab storage and works with cookies off. |
| What does Peak daily views mean? | The busiest UTC day in the selected period, measured in page views. It works without cookies. |
| Dashboard won't open | Run `docker compose ps` and check the [health endpoint](http://127.0.0.1:8140/health). |
| Reports stopped updating | Run `docker compose logs --tail 50 worker` to check event processing. |

## Optional settings

- **Privacy** lets you enable visitor recognition and journeys. The built-in banner controls only SiteKraken cookies. Enable **Require consent before tracking** to hold analytics until approval, including cookie-free analytics. Visitors can still choose to send feedback. If you need consent before any tracking, have your consent manager load the script only after approval.
- **Visitor tools** include feedback, accessibility, and cookie preferences. Group them under **Website tools** from Settings → General or keep their individual launchers.
- **Alert banner** displays a full-width announcement with independently saved Info, Warning, and Alert styling.
- **Journeys → Page flow** shows page transitions as a scrollable diagram when journeys are enabled.
- **Settings → Team** lets you invite a viewer or admin. Viewers can read reports and feedback. Admins can also change settings and manage members. Share the invitation link privately. It expires in seven days. Change a member’s role before or after they join using the dropdown beside their email.
- **Audit log** under **Admin** records site settings edits, team changes, and MCP access changes. The server owner can also view account and sign-in activity.
- **MCP** lets a compatible AI assistant read aggregate reports. Enable access under **Admin → MCP** for each eligible site, then connect Codex and select the sites to share using your SiteKraken account. For hosted instances, set the public HTTPS origin with `MCP_PUBLIC_ORIGIN`. See the [connection guide](http://127.0.0.1:8140/docs/#ai-setup).

See [tracking and privacy](docs/tracking.md) for more on cookies, clicks, and single-page apps.

## Stop, restart, or upgrade

Run these commands from the project folder.

| Task | Command |
| --- | --- |
| Stop the app | `docker compose stop` |
| Start it again | `docker compose start` |
| Check the services | `docker compose ps` |
| View recent logs | `docker compose logs --tail 50` |

**Before upgrading**, back up `.env` and the Docker volumes for PostgreSQL, ClickHouse, and the event queue. Avoid `docker compose down -v` because it deletes these volumes.

**Upgrading an installation that already has accounts?** Set `OWNER_EMAIL` in `.env` to an existing account you control before upgrading. Check the account carefully because email addresses are unverified. Existing users keep their site roles. Until an owner is assigned, nobody can add websites. The migration ignores this setting once ownership is assigned.

For a Git installation, run the following. Pausing the worker prevents it from writing events while the database updates.

```sh
git pull --ff-only
docker compose build
docker compose stop worker
docker compose up -d --no-build --wait
docker compose restart gateway
docker compose ps
```

The database migration runs automatically. See the [operations guide](docs/operations.md) for scaling, monitoring, and retrying failed writes.

## License

[MIT](LICENSE). Third-party license notices are in [app/static](app/static/).
