import asyncio
import hashlib
import os
import secrets
from typing import Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field, field_validator

from . import audit, store
from .images import square_png
from .limits import throttle

router = APIRouter()
hasher = PasswordHasher()
slots = asyncio.Semaphore(2)
dummy = hasher.hash(secrets.token_urlsafe())


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


async def authorized(request: Request):
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer "):
        return False
    uid = await store.state.get("session:" + digest(header[7:]))
    if uid:
        request.state.uid = int(uid)
    return bool(uid)


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=256)
    model_config = {"extra": "forbid"}


async def session(uid):
    token = secrets.token_urlsafe(32)
    await store.state.set("session:" + digest(token), uid, ex=43200)
    return {"token": token}


async def accept_invite(db, uid, code):
    invite = await db.fetchrow(
        """DELETE FROM invites WHERE digest=$1 AND expires>now()
     AND email=(SELECT email FROM accounts WHERE id=$2)
     AND EXISTS (SELECT 1 FROM members m WHERE m.site=invites.site AND m.account=invites.issuer AND m.role='admin')
     RETURNING site,role""",
        digest(code),
        uid,
    )
    if not invite:
        raise HTTPException(
            400, "Check the invitation link, expiry and signed-in email."
        )
    joined = await db.fetchval(
        "INSERT INTO members VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1",
        invite["site"],
        uid,
        invite["role"],
    )
    if joined:
        await audit.record(
            db, "team.joined", actor=uid, site=invite["site"], details={"role": invite["role"]},
        )
    return invite["site"]


class Registration(Credentials):
    registration_key: str = Field(default="", max_length=256)
    invitation: str = Field(default="", max_length=128)


async def require_owner(request):
    if not await store.pool.fetchval(
        "SELECT owner=$1 FROM server_settings", request.state.uid
    ):
        raise HTTPException(403, "Only the server owner can do that.")


@router.get("/api/registration")
async def registration():
    return dict(
        await store.pool.fetchrow(
            """SELECT owner IS NULL AND NOT EXISTS(SELECT FROM accounts) AS setup FROM server_settings"""
        )
    )


@router.get("/api/account")
async def account(request: Request):
    return dict(
        await store.pool.fetchrow(
            """SELECT coalesce(s.owner=a.id,false) AS owner, s.owner IS NULL AS unclaimed,
                      a.email, a.display_name, a.avatar, a.theme
               FROM accounts a CROSS JOIN server_settings s WHERE a.id=$1""",
            request.state.uid,
        )
    )


class Profile(BaseModel):
    model_config = {"extra": "forbid", "str_strip_whitespace": True}
    display_name: str | None = Field(default=None, max_length=80)
    avatar: str | None = Field(default=None, max_length=65536)
    theme: Literal["light", "dark"] | None = None

    @field_validator("avatar")
    @classmethod
    def validate_avatar(cls, value):
        return square_png(value)


@router.patch("/api/account")
async def update_account(request: Request, data: Profile):
    uid = request.state.uid
    if limited := await throttle(("profile", str(uid)), 30):
        return limited
    async with store.pool.acquire() as db, db.transaction():
        changed = await db.fetchval(
            """UPDATE accounts SET display_name=coalesce($2,display_name),
                      avatar=coalesce($3,avatar), theme=coalesce($4,theme)
               WHERE id=$1 AND (
                   ($2::text IS NOT NULL AND display_name IS DISTINCT FROM $2)
                   OR ($3::text IS NOT NULL AND avatar IS DISTINCT FROM $3)
                   OR ($4::text IS NOT NULL AND theme IS DISTINCT FROM $4)
               ) RETURNING 1""",
            uid,
            data.display_name,
            data.avatar,
            data.theme,
        )
        if changed:
            await audit.record(db, "account.updated", actor=uid)
    return await account(request)


def check_registration(setup, data):
    if setup:
        expected = os.getenv("REGISTRATION_KEY", "")
        if not 24 <= len(expected.strip()) <= 256:
            raise HTTPException(503, "Configure REGISTRATION_KEY before setup.")
        if not secrets.compare_digest(
            expected.encode(), data.registration_key.encode()
        ):
            raise HTTPException(400, "Enter the setup key from REGISTRATION_KEY.")
    elif not data.invitation:
        raise HTTPException(
            403, "Registration is closed. Ask a site admin for an invitation."
        )


@router.post("/api/register")
async def register(data: Registration):
    check_registration((await registration())["setup"], data)
    # Reject invalid links before hashing or revealing an existing account.
    # The transaction below checks and consumes the invitation atomically.
    if data.invitation and not await store.pool.fetchval(
        """SELECT 1 FROM invites i JOIN members m ON i.site=m.site AND i.issuer=m.account
           WHERE i.digest=$1 AND i.email=$2 AND i.expires>now() AND m.role='admin'""",
        digest(data.invitation),
        data.email.lower(),
    ):
        raise HTTPException(400, "Check the invitation link, expiry and invited email.")
    async with slots:
        encoded = await asyncio.to_thread(hasher.hash, data.password)
    async with store.pool.acquire() as db, db.transaction():
        # Only the first registration may proceed without a team invitation.
        unclaimed = await db.fetchval(
            "SELECT owner IS NULL FROM server_settings FOR UPDATE"
        )
        setup = unclaimed and not await db.fetchval(
            "SELECT EXISTS(SELECT FROM accounts)"
        )
        check_registration(setup, data)
        uid = await db.fetchval(
            "INSERT INTO accounts(email,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id",
            data.email.lower(),
            encoded,
        )
        if not uid:
            raise HTTPException(409, "Cannot create this account. Try signing in.")
        if setup:
            await db.execute("UPDATE server_settings SET owner=$1", uid)
        site = (
            await accept_invite(db, uid, data.invitation) if data.invitation else None
        )
        await audit.record(db, "account.registered", actor=uid)
    return {**await session(uid), "site": site}


class Code(BaseModel):
    code: str = Field(min_length=1, max_length=128)


@router.post("/api/session")
async def login(data: Credentials):
    email = data.email.lower()
    row = await store.pool.fetchrow(
        "SELECT id,password_hash FROM accounts WHERE email=$1", email
    )
    try:
        async with slots:
            await asyncio.to_thread(
                hasher.verify, row["password_hash"] if row else dummy, data.password
            )
    except VerifyMismatchError:
        if row:
            await audit.record(store.pool, "account.sign_in_failed", target=email)
        raise HTTPException(401, "Invalid email or password")
    if not row:
        raise HTTPException(401)
    await audit.record(store.pool, "account.signed_in", actor=row["id"])
    return await session(row["id"])


@router.delete("/api/session", status_code=204)
async def logout(request: Request):
    if await store.state.delete("session:" + digest(request.headers["authorization"][7:])):
        await audit.record(store.pool, "account.signed_out", actor=request.state.uid)
    return Response(status_code=204)


async def access(request, key, admin=False, db=None):
    role = await (db or store.pool).fetchval(
        "SELECT role FROM members WHERE account=$1 AND site=$2", request.state.uid, key
    )
    if not role or (admin and role != "admin"):
        raise HTTPException(403, "You do not have access to this site.")
    return role
