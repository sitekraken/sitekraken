import asyncio
import hashlib
import os
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field

from . import store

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
    await db.execute(
        "INSERT INTO members VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        invite["site"],
        uid,
        invite["role"],
    )
    return invite["site"]


class Registration(Credentials):
    registration_key: str = Field(default="", max_length=256)
    invitation: str = Field(default="", max_length=128)


class Policy(BaseModel):
    public_registration: bool


async def require_owner(request):
    if not await store.pool.fetchval(
        "SELECT owner=$1 FROM server_settings", request.state.uid
    ):
        raise HTTPException(403, "Only the server owner can do that.")


@router.get("/api/registration")
async def registration():
    return dict(
        await store.pool.fetchrow(
            """SELECT owner IS NULL AND NOT EXISTS(SELECT FROM accounts) AS setup,
            public_registration FROM server_settings"""
        )
    )


@router.get("/api/account")
async def account(request: Request):
    return dict(
        await store.pool.fetchrow(
            """SELECT coalesce(owner=$1,false) AS owner, owner IS NULL AS unclaimed,
            public_registration FROM server_settings""",
            request.state.uid,
        )
    )


@router.put("/api/registration")
async def change_registration(request: Request, data: Policy):
    await require_owner(request)
    await store.pool.execute(
        "UPDATE server_settings SET public_registration=$1", data.public_registration
    )
    return data


def check_registration(policy, data):
    if policy["setup"]:
        expected = os.getenv("REGISTRATION_KEY", "")
        if not 24 <= len(expected.strip()) <= 256:
            raise HTTPException(503, "Configure REGISTRATION_KEY before setup.")
        if not secrets.compare_digest(
            expected.encode(), data.registration_key.encode()
        ):
            raise HTTPException(400, "Enter the setup key from REGISTRATION_KEY.")
    elif not data.invitation and not policy["public_registration"]:
        raise HTTPException(
            403, "Registration is closed. Ask a site admin for an invitation."
        )


@router.post("/api/register")
async def register(data: Registration):
    check_registration(await registration(), data)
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
        # Serialize setup across replicas and recheck policy after hashing.
        policy = await db.fetchrow(
            "SELECT owner IS NULL AS unclaimed,public_registration FROM server_settings FOR UPDATE"
        )
        setup = policy["unclaimed"] and not await db.fetchval(
            "SELECT EXISTS(SELECT FROM accounts)"
        )
        check_registration({"setup": setup, **policy}, data)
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
    return {**await session(uid), "site": site}


class Code(BaseModel):
    code: str = Field(min_length=1, max_length=128)


@router.post("/api/session")
async def login(data: Credentials):
    row = await store.pool.fetchrow(
        "SELECT id,password_hash FROM accounts WHERE email=$1", data.email.lower()
    )
    try:
        async with slots:
            await asyncio.to_thread(
                hasher.verify, row["password_hash"] if row else dummy, data.password
            )
    except VerifyMismatchError:
        raise HTTPException(401, "Invalid email or password")
    if not row:
        raise HTTPException(401)
    return await session(row["id"])


@router.delete("/api/session", status_code=204)
async def logout(request: Request):
    await store.state.delete("session:" + digest(request.headers["authorization"][7:]))
    return Response(status_code=204)


async def access(request, key, admin=False, db=None):
    role = await (db or store.pool).fetchval(
        "SELECT role FROM members WHERE account=$1 AND site=$2", request.state.uid, key
    )
    if not role or (admin and role != "admin"):
        raise HTTPException(403, "You do not have access to this site.")
    return role
