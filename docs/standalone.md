# SiteKraken in one container

Use this option for a small installation. The image runs the same React dashboard, FastAPI, worker, MCP server, Nginx, ClickHouse, PostgreSQL and two Valkey processes as the regular stack. They share CPU, memory and a single persistent volume. You do not need to run setup.sh or Docker Compose.

## Render

1. Push the repository, including [render.yaml](../render.yaml) and [Dockerfile.standalone](../Dockerfile.standalone), to GitHub.
2. In Render, choose **New → Blueprint**, connect your repository and select the branch with those files.
3. Review the cost before applying. The template requests one paid Pro web service and a 10 GB persistent disk. Adjust these for your workload. Keep the disk mounted at `/data` and use one instance.
4. After deployment, open the service's **Environment** settings and copy the generated `REGISTRATION_KEY`. Open the service URL. On the **Create owner account** page, enter the key with your email and a new password.
5. The **Add website** wizard opens automatically. Enter the site name, save its allowed origins and install the generated script. Use the HTTPS service URL in production.

For manual setup, choose a Docker web service, set the Dockerfile path to `./Dockerfile.standalone`, attach the disk, set a random registration key and use `/health` for health checks. The gateway listens on Render's PORT. Only set MCP_TOKEN if you want to supply your own strong token.

Deployments are manual in the Blueprint. Back up the disk before deploying a new commit. Expect downtime when the service restarts. See [Render persistent disks](https://render.com/docs/disks) and the [Blueprint reference](https://render.com/docs/blueprint-spec).

## Local Docker

Run from the repository root. Save the generated key in your password manager before closing your shell.

```sh
docker build -f Dockerfile.standalone -t sitekraken:standalone .
export REGISTRATION_KEY="$(openssl rand -hex 32)"
printf '%s\n' "$REGISTRATION_KEY"
docker run -d --name sitekraken --restart unless-stopped \
  --stop-timeout 45 -p 127.0.0.1:8140:8080 \
  -v sitekraken-data:/data -e REGISTRATION_KEY sitekraken:standalone
```

Wait for `docker logs sitekraken` to show the gateway starting. Open [SiteKraken](http://127.0.0.1:8140/) and create the owner account with the key. If Compose already uses port 8140, choose another host port. Use a TLS reverse proxy for remote access.

## Access and data

- Use a random registration key of 24–256 characters. Keep it private. Only the initial owner setup accepts it. If the Blueprint did not generate it, run `openssl rand -hex 32`, set `REGISTRATION_KEY` in the web service’s **Environment** tab and redeploy.
- For upgrades with existing accounts, set `OWNER_EMAIL` to an existing account you control and redeploy. It only assigns ownership when the server has no owner. Existing site memberships stay intact.
- Only the owner can add sites. After setup, new accounts require invitations. Use **Settings → Team** to create a single-use link for the invited email. Links expire after seven days. Email ownership is not verified. Keep access restricted to trusted users.
- The MCP token is separate. Set it in the environment or retrieve the generated token privately from `/data/sitekraken/MCP_TOKEN` when no override is set. It grants aggregate access to every MCP-enabled site. SiteKraken issues its own OAuth tokens. For a custom domain, set `MCP_PUBLIC_ORIGIN` to your public HTTPS origin before connecting Codex. See the [MCP OAuth setup guide](https://sitekraken.github.io/sitekraken/docs/#mcp-oauth).
- Keep the entire volume private. It contains database credentials, accounts, settings, analytics and the queue. Sessions and live counts reset on restart.
- The supervisor runs migrations before accepting traffic. If a service exits, the supervisor stops the container so the host can restart it. Monitor logs and disk space. The API health endpoint alone does not verify event processing.
- For a consistent offline backup, stop the container cleanly before copying the volume. Test restores on a separate instance. Never run two containers against the same data directory.
- Standalone starts with its own data. It does not automatically import an existing Compose installation. Keep using Compose if you need independent scaling or process isolation.
