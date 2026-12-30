import asyncio
import base64
import json
import logging
import re
import secrets
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from unicodedata import category
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.exception_handlers import http_exception_handler
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationInfo, field_validator
from redis.exceptions import RedisError

from . import audit, auth, clicks, mcp_endpoint, mcp_oauth, metrics, retention, store, stream, team, widget_events
from .images import square_png
from .limits import source, throttle

logging.getLogger("httpx").setLevel(logging.WARNING)

default_brand_url = "https://sitekraken.com"


class Site(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    origins: list[str] = Field(default_factory=list, max_length=50)
    retention_days: int | None = Field(default=None, ge=0, le=36500)
    clicks: bool = True
    journeys: bool = False
    cookies: bool = False
    banner: bool = False
    banner_preferences_label: str = Field(default="", max_length=32)
    banner_preferences_color: str = Field(
        default="#ffffff", pattern=r"^#[0-9a-fA-F]{6}$"
    )
    banner_preferences_icon: str = Field(default="", max_length=65536)
    banner_title: str = Field(default="", max_length=100)
    banner_message: str = Field(default="", max_length=800)
    banner_allow: str = Field(default="", max_length=32)
    banner_decline: str = Field(default="", max_length=32)
    global_widget_button: bool = False
    global_widget_label: str = Field(default="", max_length=32)
    global_widget_color: str = Field(default="#182641", pattern=r"^#[0-9a-fA-F]{6}$")
    global_widget_icon: str = Field(default="", max_length=65536)
    accessibility: bool = False
    alert: bool = False
    alert_type: Literal["info", "warning", "alert"] = "alert"
    alert_info_color: str = Field(default="#182641", pattern=r"^#[0-9a-fA-F]{6}$")
    alert_info_icon: str = Field(default="", max_length=65536)
    alert_warning_color: str = Field(default="#804509", pattern=r"^#[0-9a-fA-F]{6}$")
    alert_warning_icon: str = Field(default="", max_length=65536)
    alert_side: Literal["top", "bottom"] = "top"
    alert_text: str = Field(default="", max_length=500, validate_default=True)
    alert_color: str = Field(default="#a12626", pattern=r"^#[0-9a-fA-F]{6}$")
    alert_icon: str = Field(default="", max_length=65536)
    feedback: bool = False
    rating_enabled: bool = True
    rating_style: Literal["numbers", "stars"] = "numbers"
    rating_low: str = Field(default="Very poor", max_length=40)
    rating_high: str = Field(default="Excellent", max_length=40)
    rating_min: int = Field(default=1, ge=1, le=10, strict=True)
    rating_scale: int = Field(default=5, ge=1, le=10, strict=True, validate_default=True)
    label: str = Field(default="Feedback", min_length=1, max_length=32)
    prompt: str = Field(
        default="How was your experience?", min_length=1, max_length=120
    )
    brand: str = Field(default="SiteKraken", max_length=50)
    brand_url: str = Field(
        default_factory=lambda data: default_brand_url if data.get("brand") == "SiteKraken" else "",
        max_length=2048,
    )
    side: Literal["left", "right"] = "right"
    accessibility_side: Literal["left", "right"] = "left"
    accessibility_color: str = Field(default="#182641", pattern=r"^#[0-9a-fA-F]{6}$")
    feedback_color: str = Field(default="#182641", pattern=r"^#[0-9a-fA-F]{6}$")
    accessibility_brand: str = Field(default="SiteKraken", max_length=50)
    accessibility_brand_url: str = Field(
        default_factory=lambda data: default_brand_url if data.get("accessibility_brand") == "SiteKraken" else "",
        max_length=2048,
    )
    accessibility_icon: str = Field(default="", max_length=65536)
    feedback_icon: str = Field(default="", max_length=65536)

    @field_validator("rating_scale")
    @classmethod
    def rating_range(cls, value: int, info: ValidationInfo):
        minimum = info.data.get("rating_min", 1)
        if value < minimum:
            raise ValueError("The highest rating must be at least the lowest rating.")
        if info.data.get("rating_enabled", True) and value - minimum < 2:
            raise ValueError("Choose at least three rating values.")
        return value

    @field_validator("name", "label", "prompt")
    @classmethod
    def required_text(cls, value):
        if not value.strip():
            raise ValueError("Enter text other than spaces.")
        return value.strip()

    @field_validator("brand_url", "accessibility_brand_url")
    @classmethod
    def brand_link(cls, value):
        value = value.strip()
        if not value:
            return ""
        message = "Enter a full brand URL starting with https:// or http://."
        try:
            url = urlsplit(value)
            port = url.port
        except ValueError:
            raise ValueError(message) from None
        if (
            url.scheme not in ("http", "https")
            or not url.hostname
            or url.username is not None
            or port == 0
            or "\\" in value
            or any(c.isspace() or ord(c) < 32 or ord(c) == 127 for c in value)
        ):
            raise ValueError(message)
        return value

    @field_validator("alert_text")
    @classmethod
    def validate_alert_text(cls, value: str, info: ValidationInfo):
        if info.data.get("alert") and not value.strip():
            raise ValueError("Enter a message for the alert banner.")
        return value.strip()

    @field_validator(
        "accessibility_icon",
        "feedback_icon",
        "alert_icon",
        "global_widget_icon",
        "alert_info_icon",
        "alert_warning_icon",
        "banner_preferences_icon",
    )
    @classmethod
    def icon(cls, value):
        return square_png(value)

    mcp: bool = False

    @field_validator("origins")
    @classmethod
    def validate_origins(cls, origins):
        for value in origins:
            u = urlsplit(value)
            if (
                u.scheme not in ("http", "https")
                or not u.hostname
                or u.username is not None
                or value != f"{u.scheme}://{u.netloc}"
                or "*" in value
                or len(value) > 255
            ):
                raise ValueError("Use exact origins like https://example.org")
            _ = u.port
        return origins


@asynccontextmanager
async def lifespan(app):
    await store.connect()
    cleanup = asyncio.create_task(retention.run())
    try:
        yield
    finally:
        cleanup.cancel()
        await asyncio.gather(cleanup, return_exceptions=True)
        await store.close()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(auth.router)
app.include_router(team.router)
app.include_router(mcp_oauth.router)


app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=4)


@app.exception_handler(404)
async def missing_page(request: Request, exc):
    if (
        request.method in {"GET", "HEAD"}
        and "text/html" in request.headers.get("accept", "")
        and request.url.path.split("/")[1]
        not in {"api", "collect", "icons", "internal", "bridge"}
    ):
        return FileResponse("app/static/not-found.html", status_code=404)
    return await http_exception_handler(request, exc)


@app.get("/health")
async def health():
    await asyncio.gather(
        store.state.ping(), store.queue.ping(), store.pool.fetchval("SELECT 1")
    )
    return {"ready": True}


@app.get("/api/metrics")
async def monitoring(request: Request):
    if not await store.pool.fetchval(
        "SELECT operator FROM accounts WHERE id=$1", request.state.uid
    ):
        raise HTTPException(403)
    return await metrics.snapshot()


@app.middleware("http")
async def stats(request: Request, call_next):
    start = time.monotonic()
    try:
        response = await guard(request, call_next)
    except RedisError:
        return Response(status_code=503)
    try:
        await metrics.observe(start, response.status_code)
    except RedisError:
        pass
    return response


async def guard(request: Request, call_next):
    path = request.url.path
    if limited := await mcp_oauth.rate_limit(request):
        return limited
    public = path.startswith("/collect/")
    origin = request.headers.get("origin")
    login = request.method == "POST" and path in ("/api/session", "/api/register")
    status = request.method == "GET" and path == "/api/registration"
    if (
        not status
        and not login
        and path.startswith("/api")
        and not await auth.authorized(request)
    ):
        return await throttle(("failed", source(request)), 15) or Response(
            status_code=401
        )
    if (
        login
        or path == "/api/join"
        or (path.startswith("/api/team/") and request.method == "POST")
    ):
        limited = await throttle((path.split("/")[2], source(request)), 12)
        if limited:
            return limited
    if public:
        key = path.split("/")[-1]
        if not origin or len(key) != 20:
            return Response(status_code=403)
        request.state.site = await store.site(key)
        if origin not in request.state.site.get("origins", []):
            return Response(status_code=403)
        limited = await throttle(("collect", key), 10000, 10)
        if limited:
            limited.headers["Access-Control-Allow-Origin"] = origin
            return limited
        if request.method == "POST":
            if request.headers.get("content-type", "").split(";")[0] != "text/plain":
                return Response(status_code=415)
            if (
                not request.headers.get("content-length", "").isdigit()
                or int(request.headers["content-length"]) > 8192
            ):
                return Response(status_code=413)
    response = await call_next(request)
    if path in ("/widgets.js", "/journeys.js", "/banner.js", "/modal.js"):
        response.headers["Access-Control-Allow-Origin"] = "*"
    if public:
        response.headers["Access-Control-Expose-Headers"] = "Retry-After"
        response.headers.update(
            {"Access-Control-Allow-Origin": origin, "Vary": "Origin"}
        )
    response.headers["Cache-Control"] = (
        "public,max-age=300" if path in ("/tracker.js", "/widgets.js") else "no-store"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    )
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/api/sites")
async def sites(request: Request):
    records = await store.pool.fetch(
        "SELECT id,config,role FROM sites JOIN members ON members.site=sites.id WHERE account=$1 ORDER BY created,id",
        request.state.uid,
    )
    result = {}
    for row in records:
        cfg = json.loads(row["config"])
        result[row["id"]] = {
            **(cfg if row["role"] == "admin" else {"name": cfg["name"]}),
            "role": row["role"],
        }
    return result


@app.put("/api/sites/{key}")
async def configure(request: Request, key: str, config: Site):
    actor = request.state.uid
    value = config.model_dump_json()
    if key == "new":
        await auth.require_owner(request)
        key = secrets.token_hex(10)
        async with store.pool.acquire() as db, db.transaction():
            await db.execute(
                "INSERT INTO sites(id,config) VALUES($1,$2)",
                key,
                value,
            )
            await db.execute(
                "INSERT INTO members VALUES($1,$2,'admin')", key, actor
            )
            await audit.record(db, "site.created", actor=actor, site=key)
    else:
        async with store.pool.acquire() as db, db.transaction():
            previous = await db.fetchval("SELECT config FROM sites WHERE id=$1 FOR NO KEY UPDATE", key)
            await auth.access(request, key, True, db)
            saved = json.loads(previous)
            updated = config.model_dump()
            changed = sorted(
                field for field in saved.keys() | updated.keys()
                if saved.get(field) != updated.get(field)
            )
            await db.execute("UPDATE sites SET config=$2 WHERE id=$1", key, value)
            if changed:
                await audit.record(db, "site.updated", actor=actor, site=key, details={"fields": changed})
        await store.state.set("config:" + key, value, ex=60)
    return {"id": key}


@app.get("/api/audit")
async def audit_log(
    request: Request,
    site: str | None = None,
    before: int | None = Query(None, ge=1, le=9223372036854775807),
):
    uid = request.state.uid
    if site is not None:
        await auth.access(request, site, admin=True)
    elif not await store.pool.fetchval(
        """SELECT owner=$1 OR EXISTS(SELECT 1 FROM members WHERE account=$1 AND role='admin')
           FROM server_settings""",
        uid,
    ):
        raise HTTPException(403, "You do not have access to the audit log.")
    rows = await store.pool.fetch(
        """SELECT e.id, e.created, e.action, a.email AS actor, e.target, e.details,
                  e.site, s.config->>'name' AS site_name
            FROM audit_events e LEFT JOIN accounts a ON a.id=e.actor
            LEFT JOIN sites s ON s.id=e.site CROSS JOIN server_settings settings
            WHERE ($1::text IS NULL OR e.site=$1) AND ($2::bigint IS NULL OR e.id<$2)
              AND (settings.owner=$3 OR e.site IN (
                  SELECT site FROM members WHERE account=$3 AND role='admin'
              ))
            ORDER BY e.id DESC LIMIT 51""",
        site, before, uid,
    )
    events = [{**row, "details": json.loads(row["details"])} for row in rows[:50]]
    return {"events": events, "next": events[-1]["id"] if len(rows) > 50 else None}


async def valid_site(request: Request, key: str, days: int = Query(30, ge=1, le=90)):
    await auth.access(request, key)
    return key, days


@app.get("/api/history/{key}")
async def history(request: Request, key: str):
    await auth.access(request, key)
    return await store.history(key)


@app.get("/api/report/{key}")
async def report(args: Annotated[tuple[str, int], Depends(valid_site)]):
    report = await store.report(*args, feedback=True)
    report["cookies"] = (await store.site(args[0])).get("cookies", False)
    return report


@app.get("/collect/{key}")
async def settings(key: str, request: Request):
    return {
        k: (bool(v) if k.endswith("_icon") else v)
        for k, v in request.state.site.items()
        if k not in ("origins", "mcp", "name", "retention_days")
    }


@app.get("/icons/{key}/{widget}.png")
async def widget_icon(
    key: str,
    widget: Literal[
        "accessibility",
        "feedback",
        "alert",
        "alert_info",
        "alert_warning",
        "banner_preferences",
        "global_widget",
    ],
):
    config = await store.site(key)
    if widget.startswith("alert"):
        kind = config.get("alert_type", "alert")
        selected = "alert" if kind == "alert" else f"alert_{kind}"
        enabled = config.get("alert") and widget == selected
    elif widget == "banner_preferences":
        enabled = config.get("banner")
    else:
        enabled = config.get(
            "global_widget_button" if widget == "global_widget" else widget
        )
    if not enabled or not config.get(widget + "_icon"):
        raise HTTPException(404)
    return Response(base64.b64decode(config[widget + "_icon"]), media_type="image/png")


async def live_count(key, tab="", kind=""):
    name = "presence:" + key
    now = int(time.time())
    async with store.state.pipeline() as pipe:
        pipe.zremrangebyscore(name, 0, now - 90)
        if kind == "leave":
            pipe.zrem(name, tab)
        elif kind == "pulse":
            pipe.zadd(name, {tab: now})
            pipe.expire(name, 95)
        pipe.zcard(name)
        return (await pipe.execute())[-1]


@app.get("/api/live/{key}")
async def live(request: Request, key: str):
    await auth.access(request, key)
    return await live_count(key)


class Event(BaseModel):
    kind: Literal[
        "view",
        "visit",
        "engaged",
        "feedback",
        "pulse",
        "leave",
        "page",
        "section",
        "button",
        "link",
        "scroll",
        "accessibility",
        "feedback_widget",
        "consent",
        "enabled",
        "disabled",
        "retained",
    ]
    consented: bool = Field(default=False, strict=True)
    journey: str = Field(default="", pattern=r"^[0-9a-f]{32}$")
    seq: int = Field(default=0, ge=0, le=4294967295)
    destination: str = Field(default="", max_length=1024)
    target: str = Field(default="", max_length=64)
    section: str = Field(default="", pattern=r"^[A-Za-z0-9 _.-]{0,64}$")
    depth: int = Field(default=0, ge=0, le=100)
    tab: str = Field(default="", pattern=r"^[0-9a-f]{24}$")
    path: str = Field(pattern=r"^/[^?#\s]*$", max_length=200)
    ref: str = Field(default="Direct", pattern=r"^[a-zA-Z0-9.-]{1,150}$")
    device: Literal["Mobile", "Tablet", "Desktop"] = "Desktop"
    country: str = Field(default="Unknown", pattern=r"^([A-Z]{2}|Unknown)$")
    visitor: str = Field(default="", pattern=r"^([a-f0-9]{32})?$")
    message: str = Field(default="", max_length=1000)
    rating: int = Field(default=0, ge=0, le=10, strict=True)
    rating_min: int = Field(default=1, ge=1, le=10, strict=True)
    rating_scale: int = Field(default=5, ge=1, le=10, strict=True)

    @field_validator("target")
    @classmethod
    def control_label(cls, value, info: ValidationInfo):
        if info.data.get("kind") in ("link", "button"):
            valid = all(c == " " or category(c)[0] in "LMNPS" for c in value)
        else:
            valid = re.fullmatch(r"[A-Za-z0-9 _.-]*", value)
        if not valid:
            raise ValueError("Invalid event label")
        return value


@app.post("/collect/{key}", status_code=202)
async def collect(key: str, request: Request):
    try:
        payload = json.loads(await request.body())
        group = payload if isinstance(payload, list) else [payload]
        if not 1 <= len(group) <= 20:
            raise ValueError()
        events = [Event.model_validate(value) for value in group]
    except (ValueError, RecursionError):
        raise HTTPException(400)
    config = request.state.site
    if config.get("banner") and any(
        event.kind != "feedback" and not event.consented for event in events
    ):
        raise HTTPException(403, "Analytics consent required.")
    if len(events) > 1:
        if any(event.kind in ("feedback", "pulse", "leave") for event in events):
            raise HTTPException(400)
        limited = await throttle(("collect", key), 10000, 10, len(events) - 1)
        if limited:
            return limited
    rows = []
    for event in events:
        if event.kind in ("visit", "engaged"):
            if not event.tab:
                raise HTTPException(400)
            rows.append(
                {
                    "site": key,
                    "ts": int(time.time()),
                    "kind": event.kind,
                    "target": event.tab,
                    "path": event.path if event.kind == "visit" else "/",
                }
            )
            continue
        if event.kind in ("button", "link"):
            rows.append(clicks.row(key, config, event))
            continue
        if event.kind in widget_events.ALLOWED:
            rows.append(widget_events.row(key, config, event))
            continue
        if event.kind in ("pulse", "leave"):
            if not event.tab:
                raise HTTPException(400)
            await live_count(key, event.tab, event.kind)
            return
        if event.kind == "feedback":
            if not config["feedback"] or not event.message.strip():
                raise HTTPException(400)
            minimum = config.get("rating_min", 1)
            maximum = config.get("rating_scale", 5)
            if not config.get("rating_enabled", True):
                event.rating = 0
            if event.rating:
                if (event.rating_min, event.rating_scale) != (minimum, maximum):
                    raise HTTPException(409, "The rating scale changed. Reload the page.")
                if not minimum <= event.rating <= maximum:
                    raise HTTPException(400, "Rating is outside the selected scale.")
            event.rating_min, event.rating_scale = minimum, maximum
            limited = await throttle(
                ("feedback", key, source(request)), 5
            ) or await throttle(("site-feedback", key), 60)
            if limited:
                return limited
            event.visitor, event.ref, event.country = "", "Direct", "Unknown"
            event.device = "Desktop"
        else:
            event.message, event.rating, event.rating_min, event.rating_scale = "", 0, 1, 5
        if event.kind in ("page", "section", "scroll"):
            if not config.get("journeys") or not event.journey or not event.seq:
                raise HTTPException(403)
            event.visitor = ""
        else:
            event.journey = event.section = event.target = ""
            event.seq = event.depth = 0
        if not config["cookies"]:
            event.visitor = ""
        rows.append(
            dict(
                event.model_dump(exclude={"tab", "destination", "consented"}),
                site=key,
                ts=int(time.time()),
            )
        )
    if not await stream.enqueue(rows):
        await store.state.incrby("metrics:rejected_events", len(rows))
        raise HTTPException(503)


@app.get("/internal/reports")
async def internal_reports(
    request: Request,
    site: str | None = None,
    history: bool = False,
    days: int = Query(30, ge=1, le=90),
    report_type: Literal["clicks", "consent", "accessibility", "feedback", "journeys", "live"] | None = None,
    kind: mcp_endpoint.ClickKind | None = None,
    path: str = Query("", max_length=200),
    label: str = Query("", max_length=64),
    destination: str = Query("", max_length=1024),
    group_by: mcp_endpoint.ClickGroup = "control",
    limit: int = Query(50, ge=1, le=100),
):
    grant = await mcp_oauth.require_gateway_grant(request)
    allowed = grant.claims["sites"]
    if site is None:
        return allowed
    if site not in allowed:
        raise HTTPException(403)
    config = await store.site(site)
    if not config.get("mcp"):
        raise HTTPException(403)
    if history:
        return await store.history(site)
    if report_type == "clicks":
        clicks = await store.click_report(site, days, kind or "", path, label, destination, group_by, limit)
        return {"tracking_enabled": config.get("clicks", True), **clicks}
    if report_type == "consent":
        return {"banner_enabled": config.get("banner", False), **await store.consent_report(site, days)}
    if report_type == "accessibility":
        return {"widget_enabled": config.get("accessibility", False), **await store.accessibility_report(site, days)}
    if report_type == "feedback":
        return {"widget_enabled": config.get("feedback", False), **await store.feedback_report(site, days)}
    if report_type == "journeys":
        if not config.get("journeys"):
            return {"tracking_enabled": False}
        return {"tracking_enabled": True, **await store.journeys_report(site, days, limit)}
    if report_type == "live":
        return {"active_tabs": await live_count(site), "window_seconds": 90}
    return await store.report(site, days)


@app.get("/admin")
async def admin_page():
    return FileResponse("app/static/index.html")


@app.get("/settings")
async def legacy_settings_page(request: Request):
    query = request.url.query
    return RedirectResponse(f"/admin?{query}" if query else "/admin")


app.mount("/", StaticFiles(directory="app/static", html=True))
