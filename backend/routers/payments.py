"""Per-piece pay for fabricators and cast units: earned = pieces they returned x rate."""

from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.db import db
from lib.dates import paid_on
from lib.owner import require_owner
from models.production import Payment, PaymentCreate, PaymentSummaryRow

router = APIRouter(dependencies=[Depends(require_owner)])


def _when(day: str):
    try:
        return paid_on(day)
    except ValueError as e:
        raise HTTPException(400, str(e) if "future" in str(e) else "Invalid date")


def _aware(doc: dict) -> dict:
    dt = doc.get("created_at")
    if dt is not None and dt.tzinfo is None:
        doc["created_at"] = dt.replace(tzinfo=timezone.utc)
    return doc


async def earning_lines(workers: dict[str, dict]) -> list[tuple[str, dict, float]]:
    """(worker_id, return movement, rate) for every return. Uses the rate saved on each return; older
    returns without a saved rate, or found only by code, use the worker's current rate."""
    out: list[tuple[str, dict, float]] = []
    unit_owner: dict[tuple, str] = {}
    for u in await db.stock_units.find({}, {"_id": 0, "lot_id": 1, "full_code": 1, "department": 1,
                                             "fab_worker_id": 1, "cast_worker_id": 1}).to_list(100000):
        wid = u.get("fab_worker_id") if u["department"] == "fabrication" else u.get("cast_worker_id") if u["department"] == "cast" else ""
        if wid:
            unit_owner[(u["lot_id"], u["full_code"], u["department"])] = wid
    moves = await db.movements.find(
        {"type": "move", "undone": {"$ne": True}, "from_department": {"$in": ["fabrication", "cast"]}},
        {"_id": 0, "lot_id": 1, "from_code": 1, "from_department": 1, "quantity": 1, "pay_worker_id": 1, "pay_rate": 1,
         "created_at": 1, "item_name": 1, "to_department": 1},
    ).sort("created_at", 1).to_list(100000)
    for m in moves:
        wid = m.get("pay_worker_id") or unit_owner.get((m["lot_id"], m["from_code"], m["from_department"]))
        if wid not in workers:
            continue
        rate = m.get("pay_rate")
        if rate is None:
            rate = float(workers[wid].get("rate", 0) or 0)
        out.append((wid, m, float(rate)))
    return out


async def _earned_by_worker(workers: dict[str, dict]) -> dict[str, tuple[int, float]]:
    """(pieces returned, amount earned) per worker."""
    out: dict[str, tuple[int, float]] = {}
    for wid, m, rate in await earning_lines(workers):
        pcs, amt = out.get(wid, (0, 0.0))
        out[wid] = (pcs + int(m["quantity"]), amt + int(m["quantity"]) * rate)
    return out


@router.get("/payments/summary", response_model=list[PaymentSummaryRow])
async def payment_summary(role: str = "fabrication"):
    if role not in ("fabrication", "cast"):
        raise HTTPException(400, "Role must be fabrication or cast")
    workers = {w["id"]: w for w in await db.workers.find({"role": role}, {"_id": 0}).sort("code", 1).to_list(1000)}
    earned = await _earned_by_worker(workers)
    paid: dict[str, float] = {}
    for p in await db.payments.find({"worker_id": {"$in": list(workers)}, "voided": {"$ne": True}},
                                    {"_id": 0, "worker_id": 1, "amount": 1}).to_list(100000):
        paid[p["worker_id"]] = paid.get(p["worker_id"], 0.0) + float(p["amount"])
    rows = []
    for wid, w in workers.items():
        pcs, amt = earned.get(wid, (0, 0.0))
        pd = round(paid.get(wid, 0.0), 2)
        rows.append(PaymentSummaryRow(worker_id=wid, name=w["name"], code=w["code"], role=role, active=w.get("active", True),
                                      rate=float(w.get("rate", 0) or 0), returned=pcs, earned=round(amt, 2), paid=pd,
                                      balance=round(amt - pd, 2)))
    return rows


@router.get("/payments", response_model=list[Payment])
async def list_payments(worker_id: str | None = None):
    q = {"worker_id": worker_id} if worker_id else {}
    docs = await db.payments.find(q, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [Payment(**_aware(d)) for d in docs]


@router.post("/payments", response_model=Payment)
async def record_payment(body: PaymentCreate):
    w = await db.workers.find_one({"id": body.worker_id, "role": {"$in": ["fabrication", "cast"]}}, {"_id": 0})
    if not w:
        raise HTTPException(404, "Person not found")
    p = Payment(worker_id=w["id"], worker_name=w["name"], worker_code=w["code"], amount=round(body.amount, 2), created_at=_when(body.date),
                notes=body.notes.strip())
    await db.payments.insert_one(p.model_dump())
    return p


@router.post("/payments/{payment_id}/void", response_model=Payment)
async def void_payment(payment_id: str):
    doc = await db.payments.find_one_and_update({"id": payment_id, "voided": {"$ne": True}}, {"$set": {"voided": True}},
                                                projection={"_id": 0})
    if not doc:
        raise HTTPException(400, "Payment not found or already cancelled")
    doc["voided"] = True
    return Payment(**_aware(doc))
