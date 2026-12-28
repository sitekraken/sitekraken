import secrets
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr

from . import auth, store

router = APIRouter()


class Role(BaseModel):
    role: Literal["admin", "viewer"]


class Invite(Role):
    email: EmailStr


@router.get("/api/team/{key}")
async def team(request: Request, key: str):
    await auth.access(request, key, True)
    members = await store.pool.fetch(
        """SELECT a.id,a.email,m.role FROM accounts a JOIN members m ON a.id=m.account WHERE m.site=$1 ORDER BY a.email""",
        key,
    )
    pending = await store.pool.fetch(
        "SELECT email,role FROM invites WHERE site=$1 AND expires>now()", key
    )
    return {
        "me": request.state.uid,
        "members": [dict(r) for r in members],
        "pending": [dict(r) for r in pending],
    }


@router.post("/api/team/{key}")
async def invite(request: Request, key: str, data: Invite):
    await auth.access(request, key, True)
    code = secrets.token_urlsafe(32)
    email = data.email.lower()
    if await store.pool.fetchval(
        "SELECT 1 FROM accounts JOIN members ON account=id WHERE email=$1 AND site=$2",
        email,
        key,
    ):
        raise HTTPException(409, "This email is already a member.")
    await store.pool.execute(
        """INSERT INTO invites(site,email,role,digest,expires,issuer)
    VALUES($1,$2,$3,$4,now()+interval '7 days',$5)
    ON CONFLICT(site,email) DO UPDATE SET role=excluded.role,digest=excluded.digest,expires=excluded.expires,issuer=excluded.issuer""",
        key,
        email,
        data.role,
        auth.digest(code),
        request.state.uid,
    )
    return {"code": code}


@router.delete("/api/team/{key}/invite")
async def revoke(request: Request, key: str, email: EmailStr):
    await auth.access(request, key, True)
    await store.pool.execute(
        "DELETE FROM invites WHERE email=$1 AND site=$2", email.lower(), key
    )
    return {"ok": True}


@router.post("/api/join")
async def join(request: Request, data: auth.Code):
    uid = request.state.uid
    async with store.pool.acquire() as db, db.transaction():
        return {"id": await auth.accept_invite(db, uid, data.code)}


@router.put("/api/team/{key}/{account}")
@router.delete("/api/team/{key}/{account}")
async def modify(request: Request, key: str, account: int, data: Role | None = None):
    if account == request.state.uid:
        raise HTTPException(400, "You cannot change your own access.")
    async with store.pool.acquire() as db, db.transaction():
        await db.execute("SELECT id FROM sites WHERE id=$1 FOR UPDATE", key)
        await auth.access(request, key, True, db)
        if await db.fetchval("SELECT owner=$1 FROM server_settings", account):
            raise HTTPException(403, "The server owner's access cannot be changed.")
        if request.method == "DELETE":
            await db.execute(
                "DELETE FROM members WHERE site=$1 AND account=$2", key, account
            )
        elif data:
            await db.execute(
                "UPDATE members SET role=$3 WHERE site=$1 AND account=$2",
                key,
                account,
                data.role,
            )
        else:
            raise HTTPException(400)
        await db.execute(
            "DELETE FROM invites WHERE site=$1 AND issuer=$2", key, account
        )
    return {"ok": True}
