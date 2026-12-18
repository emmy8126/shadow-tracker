"""Single-owner access: the app has exactly one account allowed in.

The owner is claimed once per environment. If ADMIN_EMAIL is set, only a Clerk-verified
account with that email can claim it; otherwise the first account that signs in becomes
the owner. Every other signed-in account gets 403.
"""

import os

import requests
from fastapi import Depends, HTTPException
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

from clerk_auth import require_user
from lib.db import db

ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
OWNER_DOC_ID = f"owner-{ENV}"


def _verified_emails(user_id: str) -> list[str]:
    r = requests.get(
        f"https://api.clerk.com/v1/users/{user_id}",
        timeout=10,
        headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"},
    )
    r.raise_for_status()
    return [
        e["email_address"].lower()
        for e in r.json().get("email_addresses", [])
        if (e.get("verification") or {}).get("status") == "verified"
    ]


async def require_owner(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    owner = await db.app_owner.find_one({"id": OWNER_DOC_ID}, {"_id": 0})
    if owner is None:
        emails = await run_in_threadpool(_verified_emails, uid)
        allowed = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
        if allowed and not allowed.intersection(emails):
            raise HTTPException(status_code=403, detail="This app is private")
        try:
            await db.app_owner.insert_one(
                {"id": OWNER_DOC_ID, "user_id": uid, "email": emails[0] if emails else ""}
            )
        except DuplicateKeyError:
            pass
        owner = await db.app_owner.find_one({"id": OWNER_DOC_ID}, {"_id": 0})
    if owner["user_id"] != uid:
        raise HTTPException(status_code=403, detail="This app is private")
    return {"user_id": uid, "email": owner.get("email", "")}
