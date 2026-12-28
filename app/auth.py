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


class Registration(Credentials):
    registration_key: str = Field(default="", max_length=256)


@router.post("/api/register")
async def register(data: Registration):
    expected = os.getenv("REGISTRATION_KEY")
    if expected and not secrets.compare_digest(
        expected.encode(), data.registration_key.encode()
    ):
        raise HTTPException(
            400, "Enter the registration key provided by the server operator."
        )
    async with slots:
        encoded = await asyncio.to_thread(hasher.hash, data.password)
    async with store.pool.acquire() as db, db.transaction():
        uid = await db.fetchval(
            "INSERT INTO accounts(email,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id",
            data.email.lower(),
            encoded,
        )
        if not uid:
            raise HTTPException(409, "Cannot create this account. Try signing in.")
    return await session(uid)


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
