"""Seeds labeled sample data (sample: true) matching the Shadow example. Idempotent:
does nothing if any fabric already exists. Run: cd /app/backend && python seed.py"""

import asyncio
from datetime import timedelta

from lib.db import db, ensure_indexes
from models.production import DEPARTMENTS, Fabric, Lot, Movement, SizeCount, now_utc


async def main():
    await ensure_indexes()
    if await db.fabrics.count_documents({}) > 0:
        print("data exists, skipping")
        return
    t0 = now_utc() - timedelta(days=10)
    shadow = Fabric(name="Shadow", total_meters=500, available_meters=0, created_at=t0)
    japanese = Fabric(name="Japanese", total_meters=700, available_meters=80, created_at=t0)
    movements: list[Movement] = [
        Movement(type="purchase", item_name="Shadow", to_department="factory", quantity=500, unit="m", created_at=t0),
        Movement(type="purchase", item_name="Japanese", to_department="factory", quantity=700, unit="m", created_at=t0),
    ]

    def stock(**kw: int) -> dict[str, int]:
        return {d: kw.get(d, 0) for d in DEPARTMENTS}

    shd = Lot(lot_number="SHA-001", item_name="Shadow", fabric_id=shadow.id, fabric_name="Shadow", meters_used=500,
              total_pieces=900, sizes=[SizeCount(size="M", count=300), SizeCount(size="L", count=350), SizeCount(size="XL", count=250)],
              stock=stock(fabrication=28, cast=2, pressing=570, shop=300), created_at=t0 + timedelta(days=1))
    jap = Lot(lot_number="JAP-001", item_name="Japanese", fabric_id=japanese.id, fabric_name="Japanese", meters_used=620,
              total_pieces=1100, sizes=[SizeCount(size="M", count=400), SizeCount(size="L", count=400), SizeCount(size="XL", count=300)],
              stock=stock(fabrication=400, pressing=700), created_at=t0 + timedelta(days=2))

    def mv(lot: Lot, src: str, dst: str, qty: int, before: int, day: int) -> Movement:
        return Movement(type="move", lot_id=lot.id, lot_number=lot.lot_number, item_name=lot.item_name,
                        from_department=src, to_department=dst, quantity=qty, unit="pcs",
                        available_before=before, left_at_from=before - qty, created_at=t0 + timedelta(days=day))

    movements += [
        Movement(type="cut", lot_id=shd.id, lot_number=shd.lot_number, item_name="Shadow", from_department="factory",
                 to_department="cutting", quantity=900, unit="pcs", notes="500 m used · M: 300, L: 350, XL: 250", created_at=shd.created_at),
        Movement(type="cut", lot_id=jap.id, lot_number=jap.lot_number, item_name="Japanese", from_department="factory",
                 to_department="cutting", quantity=1100, unit="pcs", notes="620 m used · M: 400, L: 400, XL: 300", created_at=jap.created_at),
        mv(shd, "cutting", "fabrication", 900, 900, 3),
        mv(jap, "cutting", "fabrication", 1100, 1100, 3),
        mv(shd, "fabrication", "cast", 872, 900, 5),
        mv(jap, "fabrication", "cast", 700, 1100, 5),
        mv(shd, "cast", "pressing", 870, 872, 6),
        mv(jap, "cast", "pressing", 700, 700, 6),
        mv(shd, "pressing", "shop", 300, 870, 8),
    ]
    await db.fabrics.insert_many([{**f.model_dump(), "sample": True} for f in (shadow, japanese)])
    await db.lots.insert_many([{**l.model_dump(), "sample": True} for l in (shd, jap)])
    await db.movements.insert_many([{**m.model_dump(), "sample": True} for m in movements])
    print("seeded")


if __name__ == "__main__":
    asyncio.run(main())
