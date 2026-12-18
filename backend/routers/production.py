import re
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.db import db
from lib.owner import require_owner
from models.production import (
    DEPARTMENTS,
    CutLotCreate,
    Dashboard,
    DepartmentItem,
    DepartmentSummary,
    Fabric,
    FabricPurchaseCreate,
    ItemStockRow,
    Lot,
    Movement,
    MoveCreate,
)

router = APIRouter(dependencies=[Depends(require_owner)])


def _aware(doc: dict) -> dict:
    dt = doc.get("created_at")
    if dt is not None and dt.tzinfo is None:
        doc["created_at"] = dt.replace(tzinfo=timezone.utc)
    return doc


@router.get("/me")
async def me(owner: dict = Depends(require_owner)):
    return {"is_owner": True, "email": owner["email"]}


# ---------- Fabrics (factory inventory) ----------

@router.get("/fabrics", response_model=list[Fabric])
async def list_fabrics():
    docs = await db.fabrics.find({}, {"_id": 0}).sort("name", 1).to_list(1000)
    return [Fabric(**_aware(d)) for d in docs]


@router.post("/fabrics/purchase", response_model=Fabric)
async def purchase_fabric(body: FabricPurchaseCreate):
    name = body.name.strip()
    existing = await db.fabrics.find_one(
        {"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}}, {"_id": 0}
    )
    if existing:
        await db.fabrics.update_one(
            {"id": existing["id"]},
            {"$inc": {"total_meters": body.meters, "available_meters": body.meters}},
        )
        fabric = Fabric(**_aware(await db.fabrics.find_one({"id": existing["id"]}, {"_id": 0})))
    else:
        fabric = Fabric(name=name, total_meters=body.meters, available_meters=body.meters)
        await db.fabrics.insert_one(fabric.model_dump())
    notes = " · ".join(x for x in [f"Supplier: {body.supplier}" if body.supplier else "", body.notes] if x)
    await db.movements.insert_one(
        Movement(type="purchase", item_name=fabric.name, to_department="factory",
                 quantity=body.meters, unit="m", notes=notes).model_dump()
    )
    return fabric


# ---------- Lots ----------

@router.get("/lots", response_model=list[Lot])
async def list_lots():
    docs = await db.lots.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return [Lot(**_aware(d)) for d in docs]


@router.post("/lots", response_model=Lot)
async def cut_lot(body: CutLotCreate):
    fabric = await db.fabrics.find_one({"id": body.fabric_id}, {"_id": 0})
    if not fabric:
        raise HTTPException(status_code=404, detail="Fabric not found")
    total = sum(s.count for s in body.sizes)
    if total <= 0:
        raise HTTPException(status_code=400, detail="Enter at least one piece")
    res = await db.fabrics.update_one(
        {"id": body.fabric_id, "available_meters": {"$gte": body.meters_used}},
        {"$inc": {"available_meters": -body.meters_used}},
    )
    if res.modified_count == 0:
        raise HTTPException(
            status_code=400,
            detail=f"Only {fabric['available_meters']:g} m of {fabric['name']} available",
        )
    count = await db.lots.count_documents({"fabric_id": body.fabric_id})
    prefix = re.sub(r"[^A-Z]", "", fabric["name"].upper())[:3] or "LOT"
    lot = Lot(
        lot_number=f"{prefix}-{count + 1:03d}",
        item_name=body.item_name.strip() or fabric["name"],
        fabric_id=fabric["id"],
        fabric_name=fabric["name"],
        meters_used=body.meters_used,
        total_pieces=total,
        sizes=[s for s in body.sizes if s.count > 0],
        stock={d: (total if d == "cutting" else 0) for d in DEPARTMENTS},
    )
    await db.lots.insert_one(lot.model_dump())
    sizes_txt = ", ".join(f"{s.size}: {s.count}" for s in lot.sizes)
    await db.movements.insert_one(
        Movement(type="cut", lot_id=lot.id, lot_number=lot.lot_number, item_name=lot.item_name,
                 from_department="factory", to_department="cutting", quantity=total, unit="pcs",
                 notes=f"{body.meters_used:g} m used · {sizes_txt}" + (f" · {body.notes}" if body.notes else "")
                 ).model_dump()
    )
    return lot


@router.post("/lots/{lot_id}/move", response_model=Lot)
async def move_lot(lot_id: str, body: MoveCreate):
    lot = await db.lots.find_one({"id": lot_id}, {"_id": 0})
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    src = body.from_department
    if src == "shop":
        raise HTTPException(status_code=400, detail="Shop is the last department")
    dst = DEPARTMENTS[DEPARTMENTS.index(src) + 1]
    available = lot["stock"].get(src, 0)
    res = await db.lots.update_one(
        {"id": lot_id, f"stock.{src}": {"$gte": body.quantity}},
        {"$inc": {f"stock.{src}": -body.quantity, f"stock.{dst}": body.quantity}},
    )
    if res.modified_count == 0:
        raise HTTPException(status_code=400, detail=f"Only {available} pcs available at {src}")
    await db.movements.insert_one(
        Movement(type="move", lot_id=lot_id, lot_number=lot["lot_number"], item_name=lot["item_name"],
                 from_department=src, to_department=dst, quantity=body.quantity, unit="pcs",
                 available_before=available, left_at_from=available - body.quantity,
                 notes=body.notes).model_dump()
    )
    return Lot(**_aware(await db.lots.find_one({"id": lot_id}, {"_id": 0})))


# ---------- History & dashboard ----------

@router.get("/movements", response_model=list[Movement])
async def list_movements(lot_id: str | None = None):
    q = {"lot_id": lot_id} if lot_id else {}
    docs = await db.movements.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return [Movement(**_aware(d)) for d in docs]


@router.get("/dashboard", response_model=Dashboard)
async def dashboard():
    fabrics = [Fabric(**_aware(d)) for d in await db.fabrics.find({}, {"_id": 0}).sort("name", 1).to_list(1000)]
    lots = await db.lots.find({}, {"_id": 0}).to_list(5000)
    by_item: dict[str, dict[str, int]] = {}
    for lot in lots:
        row = by_item.setdefault(lot["item_name"], {d: 0 for d in DEPARTMENTS})
        for d in DEPARTMENTS:
            row[d] += lot["stock"].get(d, 0)
    rows = [ItemStockRow(item_name=k, stock=v, total=sum(v.values())) for k, v in sorted(by_item.items())]
    departments = [
        DepartmentSummary(
            department=d,
            total=sum(r.stock[d] for r in rows),
            items=[DepartmentItem(item_name=r.item_name, pieces=r.stock[d]) for r in rows if r.stock[d] > 0],
        )
        for d in DEPARTMENTS
    ]
    shop = departments[-1].total
    recent = [Movement(**_aware(d)) for d in await db.movements.find({}, {"_id": 0}).sort("created_at", -1).to_list(6)]
    return Dashboard(
        fabric_meters=round(sum(f.available_meters for f in fabrics), 2),
        fabrics=fabrics,
        in_process_pieces=sum(dp.total for dp in departments[:-1]),
        shop_pieces=shop,
        lot_count=len(lots),
        departments=departments,
        rows=rows,
        recent=recent,
    )


@router.delete("/sample-data")
async def clear_sample_data():
    """Removes the demo records created by seed.py (marked sample: true)."""
    r1 = await db.fabrics.delete_many({"sample": True})
    r2 = await db.lots.delete_many({"sample": True})
    r3 = await db.movements.delete_many({"sample": True})
    return {"deleted": r1.deleted_count + r2.deleted_count + r3.deleted_count}


@router.get("/sample-data")
async def sample_data_status():
    return {"has_sample": await db.lots.count_documents({"sample": True}) + await db.fabrics.count_documents({"sample": True}) > 0}
