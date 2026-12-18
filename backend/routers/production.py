import re
from datetime import timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from lib.db import db
from lib.owner import require_owner
from models.production import (
    DEPARTMENTS,
    ROLE_PREFIX,
    CutLotCreate,
    Dashboard,
    DepartmentItem,
    DepartmentSummary,
    Fabric,
    FabricBulkCreate,
    FabricPurchaseCreate,
    ItemStockRow,
    Lot,
    LotView,
    Movement,
    MoveCreate,
    MoveResult,
    NextCode,
    PiecesCreate,
    SellCreate,
    StockUnit,
    Tag,
    Vendor,
    VendorCreate,
    WorkerReportRow,
    Worker,
    WorkerCreate,
    WorkerUpdate,
    now_utc,
)

router = APIRouter(dependencies=[Depends(require_owner)])
SEP = "/"


def _aware(doc: dict) -> dict:
    for k in ("created_at", "updated_at", "completed_at"):
        dt = doc.get(k)
        if dt is not None and dt.tzinfo is None:
            doc[k] = dt.replace(tzinfo=timezone.utc)
    return doc


def full_code(*parts: str) -> str:
    return SEP.join(p for p in parts if p)


async def _next_seq_code(coll, field: str, prefix: str, extra: dict | None = None) -> str:
    """Next PREFIX-NN after the highest existing one (2 digits, grows past 99)."""
    pat = re.compile(rf"^{re.escape(prefix)}-(\d+)$", re.I)
    q = {field: {"$regex": f"^{re.escape(prefix)}-\\d+$", "$options": "i"}, **(extra or {})}
    nums = [int(m.group(1)) for d in await coll.find(q, {field: 1}).to_list(10000) if (m := pat.match(d[field]))]
    return f"{prefix}-{(max(nums) if nums else 0) + 1:02d}"


def batch_prefix(name: str) -> str:
    words = re.findall(r"[A-Za-z0-9]+", name.upper())
    if not words:
        return "BAT"
    if len(words) > 1:
        return "".join(w[0] for w in words)[:3]
    return words[0][:3]


@router.get("/me")
async def me(owner: dict = Depends(require_owner)):
    return {"is_owner": True, "email": owner["email"]}


# ---------- Team ----------

async def _worker_pieces() -> dict[str, int]:
    out: dict[str, int] = {}
    units = await db.stock_units.find({"quantity": {"$gt": 0}, "department": {"$in": ["cutting", "fabrication", "cast"]}},
                                      {"_id": 0}).to_list(20000)
    lot_cutter = {l["id"]: l.get("cutter_id", "") for l in await db.lots.find({}, {"_id": 0, "id": 1, "cutter_id": 1}).to_list(10000)}
    for u in units:
        wid = {"cutting": lot_cutter.get(u["lot_id"], ""), "fabrication": u.get("fab_worker_id", ""),
               "cast": u.get("cast_worker_id", "")}[u["department"]]
        if wid:
            out[wid] = out.get(wid, 0) + u["quantity"]
    return out


@router.get("/workers", response_model=list[Worker])
async def list_workers():
    pieces = await _worker_pieces()
    docs = await db.workers.find({}, {"_id": 0}).sort([("role", 1), ("code", 1)]).to_list(1000)
    return [Worker(**{**_aware(d), "current_pieces": pieces.get(d["id"], 0)}) for d in docs]


@router.get("/workers/next-code", response_model=NextCode)
async def next_worker_code(role: str):
    if role not in ROLE_PREFIX:
        raise HTTPException(400, "Unknown role")
    return NextCode(code=await _next_seq_code(db.workers, "code", ROLE_PREFIX[role], {"role": role}))


@router.post("/workers", response_model=Worker)
async def create_worker(body: WorkerCreate):
    code = body.code.strip().upper() or await _next_seq_code(db.workers, "code", ROLE_PREFIX[body.role], {"role": body.role})
    if await db.workers.find_one({"role": body.role, "code": code}):
        raise HTTPException(409, f"Code {code} is already used")
    w = Worker(name=body.name.strip(), code=code, role=body.role, rate=body.rate)
    await db.workers.insert_one(w.model_dump(exclude={"current_pieces"}))
    return w


@router.patch("/workers/{worker_id}", response_model=Worker)
async def update_worker(worker_id: str, body: WorkerUpdate):
    w = await db.workers.find_one({"id": worker_id}, {"_id": 0})
    if not w:
        raise HTTPException(404, "Person not found")
    upd = body.model_dump(exclude_none=True)
    if "code" in upd:
        upd["code"] = upd["code"].strip().upper()
        if await db.workers.find_one({"role": w["role"], "code": upd["code"], "id": {"$ne": worker_id}}):
            raise HTTPException(409, f"Code {upd['code']} is already used")
    if "name" in upd:
        upd["name"] = upd["name"].strip()
    if upd:
        await db.workers.update_one({"id": worker_id}, {"$set": upd})
    pieces = await _worker_pieces()
    d = await db.workers.find_one({"id": worker_id}, {"_id": 0})
    return Worker(**{**_aware(d), "current_pieces": pieces.get(worker_id, 0)})


# ---------- Vendors ----------

@router.get("/vendors", response_model=list[Vendor])
async def list_vendors():
    stats: dict[str, tuple[int, float]] = {}
    for f in await db.fabrics.find({"vendor_id": {"$nin": ["", None]}}, {"_id": 0, "vendor_id": 1, "total_meters": 1}).to_list(100000):
        b, m = stats.get(f["vendor_id"], (0, 0.0))
        stats[f["vendor_id"]] = (b + 1, m + f["total_meters"])
    docs = await db.vendors.find({}, {"_id": 0}).sort("name", 1).to_list(1000)
    return [Vendor(**{**_aware(d), "batches": stats.get(d["id"], (0, 0))[0], "meters": round(stats.get(d["id"], (0, 0))[1], 2)})
            for d in docs]


@router.post("/vendors", response_model=Vendor)
async def create_vendor(body: VendorCreate):
    name = body.name.strip()
    if await db.vendors.find_one({"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}}):
        raise HTTPException(409, f"Vendor {name} already exists")
    v = Vendor(name=name)
    await db.vendors.insert_one(v.model_dump(exclude={"batches", "meters"}))
    return v


# ---------- Fabric batches ----------

@router.get("/fabrics", response_model=list[Fabric])
async def list_fabrics():
    docs = await db.fabrics.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return [Fabric(**_aware(d)) for d in docs]


@router.get("/fabrics/next-batch-no", response_model=NextCode)
async def next_batch_no(name: str):
    return NextCode(code=await _next_seq_code(db.fabrics, "batch_no", batch_prefix(name)))


@router.post("/fabrics/purchase-bulk", response_model=list[Fabric])
async def purchase_fabric_bulk(body: FabricBulkCreate):
    """Validates every row first so a bad row saves nothing; then saves them in order."""
    vendor_ids = {r.vendor_id for r in body.rows if r.vendor_id}
    found = {v["id"] for v in await db.vendors.find({"id": {"$in": list(vendor_ids)}}, {"id": 1}).to_list(1000)}
    seen: set[str] = set()
    for i, r in enumerate(body.rows, 1):
        if r.vendor_id and r.vendor_id not in found:
            raise HTTPException(400, f"Row {i}: vendor not found")
        bn = r.batch_no.strip().upper()
        if bn:
            if SEP in bn:
                raise HTTPException(400, f"Row {i}: batch number cannot contain '{SEP}'")
            if bn in seen or await db.fabrics.find_one({"batch_no": bn}):
                raise HTTPException(409, f"Row {i}: batch {bn} already exists")
            seen.add(bn)
    return [await purchase_fabric(r) for r in body.rows]


@router.post("/fabrics/purchase", response_model=Fabric)
async def purchase_fabric(body: FabricPurchaseCreate):
    name = body.name.strip()
    batch_no = body.batch_no.strip().upper() or await _next_seq_code(db.fabrics, "batch_no", batch_prefix(name))
    if SEP in batch_no:
        raise HTTPException(400, f"Batch number cannot contain '{SEP}'")
    vendor = None
    if body.vendor_id:
        vendor = await db.vendors.find_one({"id": body.vendor_id}, {"_id": 0})
        if not vendor:
            raise HTTPException(400, "Vendor not found")
    fabric = Fabric(batch_no=batch_no, name=name, total_meters=body.meters, available_meters=body.meters,
                    supplier=vendor["name"] if vendor else "", vendor_id=vendor["id"] if vendor else "",
                    rate_per_meter=body.rate_per_meter)
    try:
        await db.fabrics.insert_one(fabric.model_dump())
    except DuplicateKeyError:
        raise HTTPException(409, f"Batch {batch_no} already exists")
    notes = " · ".join(x for x in [f"Vendor: {fabric.supplier}" if fabric.supplier else "",
                                   f"₹{body.rate_per_meter:g}/m" if body.rate_per_meter else "", body.notes] if x)
    await db.movements.insert_one(
        Movement(type="purchase", batch_no=batch_no, item_name=name, to_department="factory", to_code=batch_no,
                 quantity=body.meters, unit="m", notes=notes).model_dump()
    )
    return fabric


# ---------- Lots ----------

async def _lot_views(q: dict) -> list[LotView]:
    lots = await db.lots.find(q, {"_id": 0}).sort("created_at", -1).to_list(5000)
    units = await db.stock_units.find({"lot_id": {"$in": [l["id"] for l in lots]}, "quantity": {"$gt": 0}},
                                      {"_id": 0}).to_list(50000)
    by_lot: dict[str, list[StockUnit]] = {}
    for u in units:
        by_lot.setdefault(u["lot_id"], []).append(StockUnit(**_aware(u)))
    out = []
    for l in lots:
        us = sorted(by_lot.get(l["id"], []), key=lambda u: (DEPARTMENTS.index(u.department), u.full_code))
        stock = {d: sum(u.quantity for u in us if u.department == d) for d in DEPARTMENTS}
        out.append(LotView(**_aware(l), stock=stock, units=us))
    return out


@router.get("/lots", response_model=list[LotView])
async def list_lots():
    return await _lot_views({})


@router.post("/lots", response_model=LotView)
async def start_cutting(body: CutLotCreate):
    batch = await db.fabrics.find_one({"id": body.batch_id}, {"_id": 0})
    if not batch:
        raise HTTPException(404, "Fabric batch not found")
    cutter = await db.workers.find_one({"id": body.cutter_id, "role": "cutting"}, {"_id": 0})
    if not cutter:
        raise HTTPException(400, "Choose who is cutting")
    res = await db.fabrics.update_one(
        {"id": body.batch_id, "available_meters": {"$gte": body.meters_used}},
        {"$inc": {"available_meters": -body.meters_used}},
    )
    if res.modified_count == 0:
        raise HTTPException(400, f"Only {batch['available_meters']:g} m left in batch {batch['batch_no']}")
    counter = await db.counters.find_one_and_update(
        {"id": "cut_no"}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER
    )
    lot = Lot(
        cut_no=f"C-{counter['seq']:02d}",
        batch_id=batch["id"],
        batch_no=batch["batch_no"],
        fabric_name=batch["name"],
        item_name=body.item_name.strip() or batch["name"],
        cutter_id=cutter["id"],
        cutter_name=cutter["name"],
        meters_used=body.meters_used,
    )
    await db.lots.insert_one(lot.model_dump())
    await db.movements.insert_one(
        Movement(type="cut", lot_id=lot.id, cut_no=lot.cut_no, batch_no=lot.batch_no, item_name=lot.item_name,
                 from_department="factory", to_department="cutting", from_code=lot.batch_no,
                 to_code=full_code(lot.batch_no, lot.cut_no), worker_name=cutter["name"],
                 quantity=body.meters_used, unit="m", notes=body.notes).model_dump()
    )
    return (await _lot_views({"id": lot.id}))[0]


@router.post("/lots/{lot_id}/pieces", response_model=LotView)
async def enter_pieces(lot_id: str, body: PiecesCreate):
    total = sum(s.count for s in body.sizes)
    if total <= 0:
        raise HTTPException(400, "Enter at least one piece")
    sizes = [s.model_dump() for s in body.sizes if s.count > 0]
    res = await db.lots.find_one_and_update(
        {"id": lot_id, "status": "cutting"},
        {"$set": {"status": "cut", "sizes": sizes, "total_pieces": total, "completed_at": now_utc()}},
        projection={"_id": 0}, return_document=ReturnDocument.AFTER,
    )
    if not res:
        if await db.lots.find_one({"id": lot_id}):
            raise HTTPException(400, "Pieces were already entered for this lot")
        raise HTTPException(404, "Lot not found")
    code = full_code(res["batch_no"], res["cut_no"])
    unit = StockUnit(lot_id=lot_id, item_name=res["item_name"], batch_no=res["batch_no"], cut_no=res["cut_no"],
                     full_code=code, department="cutting", quantity=total)
    await db.stock_units.insert_one(unit.model_dump())
    await db.movements.insert_one(
        Movement(type="pieces", lot_id=lot_id, cut_no=res["cut_no"], batch_no=res["batch_no"], item_name=res["item_name"],
                 to_department="cutting", to_code=code, worker_name=res.get("cutter_name", ""), quantity=total, unit="pcs",
                 notes=", ".join(f"{s['size']}: {s['count']}" for s in sizes)).model_dump()
    )
    return (await _lot_views({"id": lot_id}))[0]


# ---------- Stock units ----------

@router.get("/stock-units", response_model=list[StockUnit])
async def list_stock_units(department: str | None = None):
    q: dict = {"quantity": {"$gt": 0}}
    if department:
        q["department"] = department
    docs = await db.stock_units.find(q, {"_id": 0}).sort([("department", 1), ("full_code", 1)]).to_list(50000)
    return [StockUnit(**_aware(d)) for d in docs]


@router.post("/stock-units/{unit_id}/move", response_model=MoveResult)
async def move_unit(unit_id: str, body: MoveCreate):
    u = await db.stock_units.find_one({"id": unit_id}, {"_id": 0})
    if not u:
        raise HTTPException(404, "Stock not found")
    src = u["department"]
    if src == "shop":
        raise HTTPException(400, "Shop is the last department")
    dst = DEPARTMENTS[DEPARTMENTS.index(src) + 1]
    dest = {k: u.get(k, "") for k in ("lot_id", "item_name", "batch_no", "cut_no", "fab_code", "fab_name",
                                       "fab_worker_id", "cast_code", "cast_name", "cast_worker_id")}
    worker_name = ""
    worker_id = ""
    if dst in ("fabrication", "cast"):
        w = await db.workers.find_one({"id": body.worker_id, "role": dst, "active": True}, {"_id": 0})
        if not w:
            raise HTTPException(400, f"Choose who receives the pieces in {dst}")
        prefix = "fab" if dst == "fabrication" else "cast"
        dest.update({f"{prefix}_code": w["code"], f"{prefix}_name": w["name"], f"{prefix}_worker_id": w["id"]})
        worker_name, worker_id = w["name"], w["id"]
    dest_code = full_code(dest["batch_no"], dest["cut_no"], dest["fab_code"], dest["cast_code"])
    available = u["quantity"]
    pay_worker_id = u.get("fab_worker_id", "") if src == "fabrication" else u.get("cast_worker_id", "") if src == "cast" else ""
    pay_rate = None
    if pay_worker_id:
        pw = await db.workers.find_one({"id": pay_worker_id}, {"_id": 0, "rate": 1})
        pay_rate = float((pw or {}).get("rate", 0) or 0)
    res = await db.stock_units.update_one(
        {"id": unit_id, "quantity": {"$gte": body.quantity}}, {"$inc": {"quantity": -body.quantity}, "$set": {"updated_at": now_utc()}}
    )
    if res.modified_count == 0:
        raise HTTPException(400, f"Only {available} pcs available at {src}")
    target = await db.stock_units.find_one_and_update(
        {"lot_id": dest["lot_id"], "full_code": dest_code, "department": dst},
        {"$inc": {"quantity": body.quantity}, "$set": {"updated_at": now_utc()},
         "$setOnInsert": {**StockUnit(**dest, full_code=dest_code, department=dst, quantity=0).model_dump(
             exclude={"quantity", "updated_at"})}},
        upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER,
    )
    mv = Movement(type="move", lot_id=u["lot_id"], cut_no=u["cut_no"], batch_no=u["batch_no"], item_name=u["item_name"],
                  from_department=src, to_department=dst, from_code=u["full_code"], to_code=dest_code,
                  worker_name=worker_name, worker_id=worker_id, pay_worker_id=pay_worker_id, pay_rate=pay_rate,
                  quantity=body.quantity, unit="pcs", available_before=available,
                  left_at_from=available - body.quantity, notes=body.notes)
    await db.movements.insert_one(mv.model_dump())
    return MoveResult(unit=StockUnit(**_aware(target)), movement_id=mv.id)


@router.post("/stock-units/{unit_id}/sell", response_model=StockUnit)
async def sell_unit(unit_id: str, body: SellCreate):
    u = await db.stock_units.find_one({"id": unit_id}, {"_id": 0})
    if not u:
        raise HTTPException(404, "Stock not found")
    if u["department"] != "shop":
        raise HTTPException(400, "Only pieces at the Shop can be sold")
    res = await db.stock_units.find_one_and_update(
        {"id": unit_id, "quantity": {"$gte": body.quantity}},
        {"$inc": {"quantity": -body.quantity}, "$set": {"updated_at": now_utc()}},
        projection={"_id": 0}, return_document=ReturnDocument.AFTER,
    )
    if not res:
        raise HTTPException(400, f"Only {u['quantity']} pcs at the Shop")
    await db.lots.update_one({"id": u["lot_id"]}, {"$inc": {"sold": body.quantity}})
    await db.movements.insert_one(
        Movement(type="sale", lot_id=u["lot_id"], cut_no=u["cut_no"], batch_no=u["batch_no"], item_name=u["item_name"],
                 from_department="shop", to_department="sold", from_code=u["full_code"], to_code=u["full_code"],
                 quantity=body.quantity, unit="pcs", available_before=u["quantity"], left_at_from=res["quantity"],
                 notes=body.notes).model_dump()
    )
    return StockUnit(**_aware(res))


# ---------- Undo ----------

async def _unit(lot_id: str, code: str | None, dept: str | None) -> dict | None:
    return await db.stock_units.find_one({"lot_id": lot_id, "full_code": code, "department": dept}, {"_id": 0})


@router.post("/movements/{movement_id}/undo", response_model=Movement)
async def undo_movement(movement_id: str):
    m = await db.movements.find_one({"id": movement_id}, {"_id": 0})
    if not m:
        raise HTTPException(404, "Entry not found")
    if m["type"] not in ("move", "sale", "pieces"):
        raise HTTPException(400, "This entry cannot be undone")
    if m.get("bill_id"):
        raise HTTPException(400, "This sale is part of a bill — cancel the bill instead")
    claimed = await db.movements.find_one_and_update({"id": movement_id, "undone": {"$ne": True}}, {"$set": {"undone": True}})
    if not claimed:
        raise HTTPException(400, "This entry was already undone")
    qty = int(m["quantity"])
    try:
        if m["type"] == "move":
            dest = await _unit(m["lot_id"], m["to_code"], m["to_department"])
            src = await _unit(m["lot_id"], m["from_code"], m["from_department"])
            if not dest or not src:
                raise HTTPException(400, "Stock for this entry no longer exists")
            ok = await db.stock_units.update_one({"id": dest["id"], "quantity": {"$gte": qty}},
                                                 {"$inc": {"quantity": -qty}, "$set": {"updated_at": now_utc()}})
            if ok.modified_count == 0:
                raise HTTPException(400, f"Only {dest['quantity']} of these pcs are still at {m['to_department']} — "
                                         f"undo the later moves first")
            await db.stock_units.update_one({"id": src["id"]}, {"$inc": {"quantity": qty}, "$set": {"updated_at": now_utc()}})
            back = Movement(type="undo", lot_id=m["lot_id"], cut_no=m.get("cut_no"), batch_no=m.get("batch_no"),
                            item_name=m["item_name"], from_department=m["to_department"], to_department=m["from_department"],
                            from_code=m["to_code"], to_code=m["from_code"], quantity=qty, unit="pcs", undo_of=movement_id,
                            notes=f"Undo: {qty} pcs back to {m['from_department']}")
        elif m["type"] == "sale":
            src = await _unit(m["lot_id"], m["from_code"], "shop")
            if not src:
                raise HTTPException(400, "Stock for this entry no longer exists")
            await db.stock_units.update_one({"id": src["id"]}, {"$inc": {"quantity": qty}, "$set": {"updated_at": now_utc()}})
            await db.lots.update_one({"id": m["lot_id"]}, {"$inc": {"sold": -qty}})
            back = Movement(type="undo", lot_id=m["lot_id"], cut_no=m.get("cut_no"), batch_no=m.get("batch_no"),
                            item_name=m["item_name"], from_department="sold", to_department="shop",
                            from_code=m["from_code"], to_code=m["from_code"], quantity=qty, unit="pcs", undo_of=movement_id,
                            notes=f"Undo sale: {qty} pcs back to shop")
        else:  # pieces entered at cutting
            others = await db.stock_units.count_documents({"lot_id": m["lot_id"], "department": {"$ne": "cutting"}, "quantity": {"$gt": 0}})
            unit = await _unit(m["lot_id"], m["to_code"], "cutting")
            if others or not unit or unit["quantity"] != qty:
                raise HTTPException(400, "Some pieces already left Cutting — undo those moves first")
            await db.stock_units.update_one({"id": unit["id"], "quantity": qty}, {"$set": {"quantity": 0, "updated_at": now_utc()}})
            await db.lots.update_one({"id": m["lot_id"]}, {"$set": {"status": "cutting", "sizes": [], "total_pieces": 0, "completed_at": None}})
            back = Movement(type="undo", lot_id=m["lot_id"], cut_no=m.get("cut_no"), batch_no=m.get("batch_no"),
                            item_name=m["item_name"], from_department="cutting", to_department="cutting",
                            from_code=m["to_code"], to_code=m["to_code"], quantity=qty, unit="pcs", undo_of=movement_id,
                            notes="Undo: piece count removed, lot back to cutting in progress")
    except HTTPException:
        await db.movements.update_one({"id": movement_id}, {"$set": {"undone": False}})
        raise
    await db.movements.insert_one(back.model_dump())
    return back


# ---------- Tags ----------

def _tag_from_unit(u: dict, lot: dict, qty: int, date, notes: str = "") -> Tag:
    return Tag(full_code=u["full_code"], item_name=u["item_name"], department=u["department"], quantity=qty,
               batch_no=u["batch_no"], cut_no=u["cut_no"], fabric_name=lot.get("fabric_name", ""), cutter_name=lot.get("cutter_name", ""),
               fab_code=u.get("fab_code", ""), fab_name=u.get("fab_name", ""), cast_code=u.get("cast_code", ""),
               cast_name=u.get("cast_name", ""), sizes=lot.get("sizes", []), notes=notes, date=date)


@router.get("/tags", response_model=list[Tag])
async def tags(unit_ids: str = "", movement_id: str = ""):
    out: list[Tag] = []
    if movement_id:
        m = await db.movements.find_one({"id": movement_id, "type": "move"}, {"_id": 0})
        if not m:
            raise HTTPException(404, "Movement not found")
        u = await _unit(m["lot_id"], m["to_code"], m["to_department"])
        lot = await db.lots.find_one({"id": m["lot_id"]}, {"_id": 0}) or {}
        if u:
            out.append(_tag_from_unit(u, lot, int(m["quantity"]), _aware(m)["created_at"], m.get("notes", "")))
    ids = [i for i in unit_ids.split(",") if i]
    if ids:
        units = await db.stock_units.find({"id": {"$in": ids}}, {"_id": 0}).to_list(500)
        lots = {l["id"]: l for l in await db.lots.find({"id": {"$in": [u["lot_id"] for u in units]}}, {"_id": 0}).to_list(500)}
        order = {i: n for n, i in enumerate(ids)}
        for u in sorted(units, key=lambda x: order.get(x["id"], 0)):
            out.append(_tag_from_unit(u, lots.get(u["lot_id"], {}), u["quantity"], now_utc()))
    return out


# ---------- Worker report ----------

@router.get("/reports/workers", response_model=list[WorkerReportRow])
async def worker_report(role: str = "fabrication"):
    if role not in ("fabrication", "cast"):
        raise HTTPException(400, "Role must be fabrication or cast")
    settings = await db.settings.find_one({"id": "daily_summary"}, {"_id": 0}) or {}
    overdue_days = int(settings.get("overdue_days", 7))
    cutoff = now_utc() - timedelta(days=overdue_days)
    key = "fab_worker_id" if role == "fabrication" else "cast_worker_id"
    nxt = DEPARTMENTS[DEPARTMENTS.index(role) + 1]
    units = await db.stock_units.find({key: {"$nin": ["", None]}}, {"_id": 0}).to_list(50000)
    owner_of = {(u["lot_id"], u["full_code"], u["department"]): u[key] for u in units}
    rows: dict[str, dict] = {}
    for w in await db.workers.find({"role": role}, {"_id": 0}).sort("code", 1).to_list(1000):
        rows[w["id"]] = {"worker_id": w["id"], "name": w["name"], "code": w["code"], "active": w.get("active", True),
                         "given": 0, "returned": 0, "pending": 0, "last_given": None, "pending_since": None, "pending_codes": [],
                         "overdue_pieces": 0, "overdue_codes": [], "overdue_days": overdue_days}
    moves = await db.movements.find({"type": "move", "undone": {"$ne": True},
                                     "$or": [{"to_department": role}, {"from_department": role, "to_department": nxt}]},
                                    {"_id": 0}).sort("created_at", 1).to_list(50000)
    first_given: dict[tuple, object] = {}
    for m in moves:
        _aware(m)
        if m["to_department"] == role:
            wid = owner_of.get((m["lot_id"], m["to_code"], role))
            if wid in rows:
                rows[wid]["given"] += int(m["quantity"])
                rows[wid]["last_given"] = m["created_at"]
                first_given.setdefault((m["lot_id"], m["to_code"]), m["created_at"])
        else:
            wid = owner_of.get((m["lot_id"], m["from_code"], role))
            if wid in rows:
                rows[wid]["returned"] += int(m["quantity"])
    for u in units:
        if u["department"] == role and u["quantity"] > 0 and u[key] in rows:
            r = rows[u[key]]
            r["pending"] += u["quantity"]
            r["pending_codes"].append(f"{u['full_code']} ({u['quantity']})")
            since = first_given.get((u["lot_id"], u["full_code"]))
            if since and (r["pending_since"] is None or since < r["pending_since"]):
                r["pending_since"] = since
            if since and since < cutoff:
                r["overdue_pieces"] += u["quantity"]
                r["overdue_codes"].append(f"{u['full_code']} ({u['quantity']} pcs, {(now_utc() - since).days} days)")
    out = []
    for r in rows.values():
        r["return_pct"] = round(100 * r["returned"] / r["given"], 1) if r["given"] else 0.0
        out.append(WorkerReportRow(**r))
    return out


# ---------- History & dashboard ----------

@router.get("/movements", response_model=list[Movement])
async def list_movements(lot_id: str | None = None):
    q = {"lot_id": lot_id} if lot_id else {}
    docs = await db.movements.find(q, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [Movement(**_aware(d)) for d in docs]


async def stock_by_item() -> list[ItemStockRow]:
    units = await db.stock_units.find({"quantity": {"$gt": 0}}, {"_id": 0, "item_name": 1, "department": 1, "quantity": 1}).to_list(50000)
    by_item: dict[str, dict[str, int]] = {}
    for u in units:
        row = by_item.setdefault(u["item_name"], {d: 0 for d in DEPARTMENTS})
        row[u["department"]] += u["quantity"]
    return [ItemStockRow(item_name=k, stock=v, total=sum(v.values())) for k, v in sorted(by_item.items())]


@router.get("/dashboard", response_model=Dashboard)
async def dashboard():
    fabrics = [Fabric(**_aware(d)) for d in await db.fabrics.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)]
    rows = await stock_by_item()
    departments = [
        DepartmentSummary(
            department=d,
            total=sum(r.stock[d] for r in rows),
            items=[DepartmentItem(item_name=r.item_name, pieces=r.stock[d]) for r in rows if r.stock[d] > 0],
        )
        for d in DEPARTMENTS
    ]
    recent = [Movement(**_aware(d)) for d in await db.movements.find({}, {"_id": 0}).sort("created_at", -1).to_list(6)]
    return Dashboard(
        fabric_meters=round(sum(f.available_meters for f in fabrics), 2),
        fabrics=[f for f in fabrics if f.available_meters > 0],
        in_process_pieces=sum(dp.total for dp in departments[:-1]),
        shop_pieces=departments[-1].total,
        lot_count=await db.lots.count_documents({}),
        cutting_in_progress=await db.lots.count_documents({"status": "cutting"}),
        sold_pieces=sum(int(m["quantity"]) for m in await db.movements.find(
            {"type": "sale", "undone": {"$ne": True}}, {"_id": 0, "quantity": 1}).to_list(100000)),
        departments=departments,
        rows=rows,
        recent=recent,
    )


SAMPLE_COLLECTIONS = ("fabrics", "lots", "movements", "stock_units", "workers")


@router.delete("/sample-data")
async def clear_sample_data():
    """Removes the demo records created by seed.py (marked sample: true)."""
    total = 0
    for c in SAMPLE_COLLECTIONS:
        total += (await db[c].delete_many({"sample": True})).deleted_count
    return {"deleted": total}


@router.get("/sample-data")
async def sample_data_status():
    for c in SAMPLE_COLLECTIONS:
        if await db[c].count_documents({"sample": True}, limit=1):
            return {"has_sample": True}
    return {"has_sample": False}
