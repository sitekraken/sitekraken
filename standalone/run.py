"""Run the same services as Compose, supervised together on one host."""

import os
import pwd
import secrets
import signal
import socket
import subprocess
import time
from pathlib import Path

root = Path("/data/sitekraken")
children = {}
local = "127.0.0.1"


def start(name, *args, **options):
    print("Starting", name)
    # Limit inherited credentials to the services that consume them.
    needed = {
        "api": {
            "PG_PASSWORD",
            "DB_PASSWORD",
            "KV_PASSWORD",
            "MCP_BACKEND_SECRET",
            "REGISTRATION_KEY",
        },
        "mcp": {"MCP_TOKEN", "MCP_BACKEND_SECRET", "MCP_OAUTH_CLIENT_SECRET"},
        "worker": {"DB_PASSWORD", "KV_PASSWORD"},
        "clickhouse": {"DB_PASSWORD"},
    }.get(name, set())
    private = {
        "PG_PASSWORD",
        "DB_PASSWORD",
        "KV_PASSWORD",
        "MCP_BACKEND_SECRET",
        "REGISTRATION_KEY",
        "MCP_TOKEN",
        "MCP_OAUTH_CLIENT_SECRET",
    }
    env = {k: v for k, v in os.environ.items() if k not in private or k in needed}
    children[name] = subprocess.Popen(args, env=env, **options)
    return children[name]


def check():
    for name, child in children.items():
        if child.poll() is not None:
            raise RuntimeError(f"{name} exited with status {child.returncode}")


def wait_ready(*ports):
    deadline = time.monotonic() + 90
    for port in ports:
        while True:
            check()
            try:
                with socket.create_connection((local, port), timeout=1):
                    break
            except OSError:
                if time.monotonic() > deadline:
                    raise RuntimeError(f"Timeout waiting for port {port}") from None
                time.sleep(0.3)


def stop(*_):
    raise SystemExit(0)


def shutdown():
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    for name, child in reversed(children.items()):
        if child.poll() is None:
            child.send_signal(signal.SIGINT if name == "postgres" else signal.SIGTERM)
            try:
                child.wait(timeout=6)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()


def main():
    os.umask(0o077)
    account = pwd.getpwnam("postgres")
    root.mkdir(exist_ok=True)
    if os.getuid() == 0:
        os.chown(root, account.pw_uid, account.pw_gid)
        os.setgroups([])
        os.setgid(account.pw_gid)
        os.setuid(account.pw_uid)
    os.environ["HOME"] = str(root)
    os.environ["TMPDIR"] = "/tmp"
    port = int(os.getenv("PORT", "8080"))
    if not 24 <= len(os.getenv("REGISTRATION_KEY", "").strip()) <= 256:
        raise SystemExit(
            "Set REGISTRATION_KEY to a random secret of 24 to 256 characters"
        )
    for key in [
        "PG_PASSWORD",
        "DB_PASSWORD",
        "KV_PASSWORD",
        "MCP_TOKEN",
        "MCP_BACKEND_SECRET",
    ]:
        f = root / key
        if key == "MCP_TOKEN" and os.getenv(key):
            continue
        if not f.exists():
            f.write_text(secrets.token_hex(32))
        os.environ[key] = f.read_text().strip()
        if not os.environ[key]:
            raise RuntimeError(f"Empty secret file: {f}")
    for key in ["PG_HOST", "DB_HOST", "QUEUE_HOST", "API_HOST"]:
        os.environ[key] = local
    os.environ["STATE_HOST"] = "127.0.0.2"
    pg = root / "postgres"
    if not (pg / "PG_VERSION").exists():
        subprocess.run(
            [
                "initdb",
                "-D",
                pg,
                "-U",
                "kraken",
                "--auth=scram-sha-256",
                "--pwfile=/dev/stdin",
                "--encoding=UTF8",
                "--locale=C",
            ],
            input=(os.environ["PG_PASSWORD"] + "\n").encode(),
            check=True,
        )
    start("postgres", "postgres", "-D", pg, "-k", root, "-h", local)
    wait_ready(5432)
    env = {**os.environ, "PGPASSWORD": os.environ["PG_PASSWORD"]}
    if not subprocess.check_output(
        [
            "psql",
            "-h",
            local,
            "-U",
            "kraken",
            "-d",
            "postgres",
            "-Atc",
            "SELECT 1 FROM pg_database WHERE datname='kraken'",
        ],
        env=env,
    ).strip():
        subprocess.run(
            ["createdb", "-h", local, "-U", "kraken", "kraken"], env=env, check=True
        )
    start(
        "clickhouse",
        "clickhouse",
        "server",
        "--config-file=/srv/standalone/clickhouse.xml",
        cwd=root,
    )
    for name, host, limit in [("queue", local, 512), ("state", "127.0.0.2", 256)]:
        conf = root / (name + ".conf")
        conf.write_text(
            f'bind {host}\nrequirepass {os.environ["KV_PASSWORD"]}\nsave ""\nappendonly {"yes" if name == "queue" else "no"}\nmaxmemory {limit}mb\nmaxmemory-policy noeviction\n'
        )
        start(name, "valkey-server", conf, cwd=root)
    wait_ready(8123, 6379)
    subprocess.run(["python", "-m", "app.migrate"], check=True)
    start("worker", "python", "-m", "app.worker")
    for name, module, p in [("api", "main", 8000), ("mcp", "integrations", 8001)]:
        start(
            name,
            "uvicorn",
            "app." + module + ":app",
            "--host",
            local,
            "--port",
            str(p),
            "--no-access-log",
            "--no-proxy-headers",
        )
    wait_ready(8000, 8001)
    config = (
        Path("nginx.conf")
        .read_text()
        .replace("resolver 127.0.0.11 valid=5s ipv6=off;", "")
        .replace("api:8000 resolve", "127.0.0.1:8000")
        .replace("mcp:8001 resolve", "127.0.0.1:8001")
        .replace("listen 8080;", f"listen {port};")
        .replace(
            "http {",
            "http { client_body_temp_path /tmp/body; proxy_temp_path /tmp/proxy; fastcgi_temp_path /tmp/fastcgi; scgi_temp_path /tmp/scgi; uwsgi_temp_path /tmp/uwsgi;",
        )
    )
    (root / "nginx.conf").write_text("pid /tmp/nginx.pid; error_log stderr;\n" + config)
    start("gateway", "nginx", "-c", root / "nginx.conf", "-g", "daemon off;")
    while True:
        check()
        time.sleep(1)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop)
    try:
        main()
    finally:
        shutdown()
