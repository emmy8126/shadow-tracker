"""Fabric vendor report (per month) and vendor payments. Owed = value of batches with a rate - payments."""

import os
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException

from lib.dates import today_iso
from lib.db import db
from lib.dates import paid_on
from lib.owner import require_owner
from models.production import VendorPayment, VendorPaymentCreate, VendorReportRow

router = APIRouter(dependencies=[Depends(require_owner)])


def _when(day: str):
    try:
        return paid_on(day)
    except ValueError as e:
        raise HTTPException(400, str(e) if "future" in str(e) else "Invalid date")


def _tz() -> ZoneInfo:
    return ZoneInfo(os.environ.get("APP_TZ", "UTC"))


def _month_range(month: str) -> tuple[datetime, datetime]:
    try:
        y, m = (int(x) for x in month.split("-"))
        start = datetime(y, m, 1, tzinfo=_tz())
    except ValueError:
        raise HTTPException(400, "Month must look like 2026-12")
    end = datetime(y + (m == 12), m % 12 + 1, 1, tzinfo=_tz())
    return start.astimezone(timezone.utc), end.astimezone(timezone.utc)


def _aware(doc: dict) -> dict:
    dt = doc.get("created_at")
    if dt is not None and dt.tzinfo is None:
        doc["created_at"] = dt.replace(tzinfo=timezone.utc)
    return doc


@router.get("/vendors/report", response_model=list[VendorReportRow])
async def vendor_report(month: str = ""):
    start, end = _month_range(month or today_iso(os.environ.get("APP_TZ", "UTC"))[:7])
    vendors = await db.vendors.find({}, {"_id": 0}).sort("name", 1).to_list(1000)
    rows = {v["id"]: {"vendor_id": v["id"], "name": v["name"], "month_batches": 0, "month_meters": 0.0, "month_value": 0.0,
                      "month_unpriced": 0, "month_priced_meters": 0.0, "total_value": 0.0, "paid": 0.0} for v in vendors}
    for f in await db.fabrics.find({"vendor_id": {"$in": list(rows)}}, {"_id": 0}).to_list(100000):
        r = rows[f["vendor_id"]]
        value = (f.get("rate_per_meter") or 0) * f["total_meters"]
        r["total_value"] += value
        created = _aware(f)["created_at"]
        if start <= created < end:
            r["month_batches"] += 1
            r["month_meters"] += f["total_meters"]
            r["month_value"] += value
            if f.get("rate_per_meter") is None:
                r["month_unpriced"] += 1
            else:
                r["month_priced_meters"] += f["total_meters"]
    for p in await db.vendor_payments.find({"voided": {"$ne": True}}, {"_id": 0, "vendor_id": 1, "amount": 1}).to_list(100000):
        if p["vendor_id"] in rows:
            rows[p["vendor_id"]]["paid"] += float(p["amount"])
    out = []
    for r in rows.values():
        r = {k: round(v, 2) if isinstance(v, float) else v for k, v in r.items()}
        out.append(VendorReportRow(**r, balance=round(r["total_value"] - r["paid"], 2)))
    return out


@router.get("/vendor-payments", response_model=list[VendorPayment])
async def list_vendor_payments():
    docs = await db.vendor_payments.find({}, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [VendorPayment(**_aware(d)) for d in docs]


@router.post("/vendor-payments", response_model=VendorPayment)
async def record_vendor_payment(body: VendorPaymentCreate):
    v = await db.vendors.find_one({"id": body.vendor_id}, {"_id": 0})
    if not v:
        raise HTTPException(404, "Vendor not found")
    p = VendorPayment(vendor_id=v["id"], vendor_name=v["name"], amount=round(body.amount, 2), notes=body.notes.strip(),
                      created_at=_when(body.date))
    await db.vendor_payments.insert_one(p.model_dump())
    return p


@router.post("/vendor-payments/{payment_id}/void", response_model=VendorPayment)
async def void_vendor_payment(payment_id: str):
    doc = await db.vendor_payments.find_one_and_update({"id": payment_id, "voided": {"$ne": True}}, {"$set": {"voided": True}},
                                                       projection={"_id": 0})
    if not doc:
        raise HTTPException(400, "Payment not found or already cancelled")
    doc["voided"] = True
    return VendorPayment(**_aware(doc))
