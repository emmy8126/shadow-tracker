"""One-off migration to batch codes (v2). Idempotent.
- removes old-format sample data
- gives every fabric a batch number, every lot a cut number (C-NN)
- converts each lot's per-department stock into stock_units with full codes
Run: cd /app/backend && python migrate_v2.py
"""

import asyncio

from lib.db import db, ensure_indexes
from models.production import DEPARTMENTS, StockUnit
from routers.production import _next_seq_code, batch_prefix, full_code


async def main():
    if await db.counters.find_one({"id": "migrated_v2"}):
        print("already migrated")
        return
    for c in ("fabrics", "lots", "movements"):
        await db[c].delete_many({"sample": True})

    batch_map: dict[str, str] = {}
    async for f in db.fabrics.find({"batch_no": {"$exists": False}}).sort("created_at", 1):
        bn = await _next_seq_code(db.fabrics, "batch_no", batch_prefix(f["name"]))
        await db.fabrics.update_one({"id": f["id"]}, {"$set": {"batch_no": bn, "supplier": f.get("supplier", "")}})
        batch_map[f["id"]] = bn

    seq = 0
    cut_map: dict[str, tuple[str, str]] = {}
    async for l in db.lots.find({"cut_no": {"$exists": False}}).sort("created_at", 1):
        seq += 1
        cut_no = f"C-{seq:02d}"
        bn = batch_map.get(l["fabric_id"]) or (await db.fabrics.find_one({"id": l["fabric_id"]}))["batch_no"]
        cut_map[l.get("lot_number", "")] = (cut_no, bn)
        code = full_code(bn, cut_no)
        for d in DEPARTMENTS:
            q = (l.get("stock") or {}).get(d, 0)
            if q > 0:
                await db.stock_units.insert_one(StockUnit(lot_id=l["id"], item_name=l["item_name"], batch_no=bn, cut_no=cut_no,
                                                          full_code=code, department=d, quantity=q).model_dump())
        await db.lots.update_one({"id": l["id"]}, {
            "$set": {"cut_no": cut_no, "batch_id": l["fabric_id"], "batch_no": bn, "status": "cut",
                     "cutter_id": "", "cutter_name": "", "completed_at": l["created_at"]},
            "$unset": {"lot_number": "", "fabric_id": "", "stock": ""},
        })
    await db.counters.update_one({"id": "cut_no"}, {"$max": {"seq": seq}}, upsert=True)

    async for m in db.movements.find({"cut_no": {"$exists": False}}):
        cut_no, bn = cut_map.get(m.get("lot_number") or "", (None, None))
        upd = {"cut_no": cut_no, "batch_no": bn}
        if m["type"] == "purchase":
            f = await db.fabrics.find_one({"name": m["item_name"]})
            upd["batch_no"] = f["batch_no"] if f else None
        if bn:
            upd["from_code"] = full_code(bn, cut_no) if m.get("from_department") not in (None, "factory") else bn
            upd["to_code"] = full_code(bn, cut_no)
        await db.movements.update_one({"_id": m["_id"]}, {"$set": upd, "$unset": {"lot_number": ""}})

    await db.counters.insert_one({"id": "migrated_v2"})
    await ensure_indexes()
    print("migrated", len(batch_map), "batches,", seq, "lots")


if __name__ == "__main__":
    asyncio.run(main())
