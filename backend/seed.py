"""Fresh-database setup only: ensures indexes and marks the v2 migration as done.
No sample records are created (the owner enters real fabric, team and lots).
Run: cd /app/backend && python seed.py"""

import asyncio

from lib.db import db, ensure_indexes


async def main():
    await ensure_indexes()
    if await db.fabrics.count_documents({}) == 0 and await db.lots.count_documents({}) == 0:
        await db.counters.update_one({"id": "migrated_v2"}, {"$set": {"id": "migrated_v2"}}, upsert=True)
    print("ok")


if __name__ == "__main__":
    asyncio.run(main())
