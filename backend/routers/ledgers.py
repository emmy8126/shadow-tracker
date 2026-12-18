"""Debtors & creditors ledgers.

Debtors (owe you): shop customers + debtor heads you add.
Creditors (you owe): fabric vendors (fabric value with a rate − payments), fabricators/cast
(pieces returned × rate − payments) + creditor heads you add.
"""

import re
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.db import db
from lib.dates import paid_on
from lib.owner import require_owner
from lib.pdfs import ledger_pdf
from models.ledgers import (
    LedgerEntry, LedgerEntryCreate, LedgerHead, LedgerHeadCreate, LedgerLine, LedgerRow, Ledgers, LedgerStatement,
)
from routers.billing import _customer_views, _file_name, _pdf, _shop, _statement
from routers.payments import earning_lines, payment_summary
from routers.vendors import vendor_report

router = APIRouter(dependencies=[Depends(require_owner)])


def _when(day: str):
    try:
        return paid_on(day)
    except ValueError as e:
        raise HTTPException(400, str(e) if "future" in str(e) else "Invalid date")
ROLE = {"fabrication": "Fabricator", "cast": "Cast"}


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _build(party, pid, kind, name, subtitle, opening, plus_label, minus_label, raw) -> LedgerStatement:
    """raw: list of (date, ref, description, plus, minus, entry_id)."""
    raw.sort(key=lambda x: (_aware(x[0]), x[4] > 0))
    bal = round(opening, 2)
    lines = []
    for date, ref, desc, plus, minus, eid in raw:
        bal = round(bal + plus - minus, 2)
        lines.append(LedgerLine(date=_aware(date), ref=ref, description=desc, plus=round(plus, 2), minus=round(minus, 2),
                                balance=bal, entry_id=eid))
    return LedgerStatement(party=party, id=pid, kind=kind, name=name, subtitle=subtitle, opening_balance=round(opening, 2),
                           plus_label=plus_label, minus_label=minus_label, lines=lines,
                           total_plus=round(sum(x.plus for x in lines), 2), total_minus=round(sum(x.minus for x in lines), 2),
                           closing_balance=bal)


async def _head_balances() -> dict[str, float]:
    sums: dict[str, float] = {}
    for e in await db.ledger_entries.find({"voided": False}, {"_id": 0, "head_id": 1, "type": 1, "amount": 1}).to_list(100000):
        sums[e["head_id"]] = sums.get(e["head_id"], 0) + (e["amount"] if e["type"] == "charge" else -e["amount"])
    return sums


@router.get("/ledgers", response_model=Ledgers)
async def ledgers():
    debtors = [LedgerRow(party="customer", id=c.id, name=c.name, subtitle="Customer", balance=c.closing_balance)
               for c in await _customer_views({})]
    creditors = [LedgerRow(party="vendor", id=v.vendor_id, name=v.name, subtitle="Fabric vendor", balance=v.balance)
                 for v in await vendor_report("")]
    for role in ("fabrication", "cast"):
        creditors += [LedgerRow(party="worker", id=w.worker_id, name=w.name, subtitle=f"{ROLE[role]} · {w.code}", balance=w.balance)
                      for w in await payment_summary(role)]
    sums = await _head_balances()
    for h in await db.ledger_heads.find({}, {"_id": 0}).sort("name", 1).to_list(5000):
        row = LedgerRow(party="head", id=h["id"], name=h["name"], subtitle="Added by you",
                        balance=round(h.get("opening_balance", 0) + sums.get(h["id"], 0), 2))
        (debtors if h["kind"] == "debtor" else creditors).append(row)
    return Ledgers(debtors=debtors, creditors=creditors, total_debtors=round(sum(r.balance for r in debtors), 2),
                   total_creditors=round(sum(r.balance for r in creditors), 2))


async def _ledger_statement(party: str, pid: str) -> LedgerStatement:
    if party == "customer":
        st = await _statement(pid)
        c = st.customer
        raw = [(e.date, e.ref, e.description, e.debit, e.credit, "") for e in st.entries]
        return _build("customer", c.id, "debtor", c.name, c.phone, c.opening_balance, "Bill", "Received", raw)
    if party == "vendor":
        v = await db.vendors.find_one({"id": pid}, {"_id": 0})
        if not v:
            raise HTTPException(404, "Vendor not found")
        raw = []
        for f in await db.fabrics.find({"vendor_id": pid}, {"_id": 0}).to_list(100000):
            rate = f.get("rate_per_meter")
            desc = f"{f['name']} · {f['total_meters']:g} m" + (f" @ ₹{rate:g}/m" if rate is not None else " (no rate yet)")
            raw.append((f["created_at"], f.get("batch_no", ""), desc, (rate or 0) * f["total_meters"], 0.0, ""))
        for p in await db.vendor_payments.find({"vendor_id": pid, "voided": False}, {"_id": 0}).to_list(100000):
            raw.append((p["created_at"], "Paid", p.get("notes") or "Payment", 0.0, p["amount"], ""))
        return _build("vendor", pid, "creditor", v["name"], "Fabric vendor", 0, "Fabric", "Paid", raw)
    if party == "worker":
        w = await db.workers.find_one({"id": pid, "role": {"$in": ["fabrication", "cast"]}}, {"_id": 0})
        if not w:
            raise HTTPException(404, "Person not found")
        raw = []
        for _, m, rate in await earning_lines({pid: w}):
            q = int(m["quantity"])
            raw.append((m["created_at"], m.get("from_code", ""), f"{q:,} pcs {m.get('item_name', '')} returned @ ₹{rate:g}",
                        q * rate, 0.0, ""))
        for p in await db.payments.find({"worker_id": pid, "voided": {"$ne": True}}, {"_id": 0}).to_list(100000):
            raw.append((p["created_at"], "Paid", p.get("notes") or "Payment", 0.0, float(p["amount"]), ""))
        return _build("worker", pid, "creditor", w["name"], f"{ROLE[w['role']]} · {w['code']}", 0, "Work done", "Paid", raw)
    if party == "head":
        h = await db.ledger_heads.find_one({"id": pid}, {"_id": 0})
        if not h:
            raise HTTPException(404, "Ledger head not found")
        debtor = h["kind"] == "debtor"
        raw = [(e["created_at"], "", e.get("notes") or ("Charge" if e["type"] == "charge" else "Payment"),
                e["amount"] if e["type"] == "charge" else 0.0, e["amount"] if e["type"] == "payment" else 0.0, e["id"])
               for e in await db.ledger_entries.find({"head_id": pid, "voided": False}, {"_id": 0}).to_list(100000)]
        return _build("head", pid, h["kind"], h["name"], h.get("phone", ""), h.get("opening_balance", 0),
                      "They owe" if debtor else "You owe", "Received" if debtor else "Paid", raw)
    raise HTTPException(400, "Unknown ledger type")


@router.get("/ledgers/{party}/{pid}/statement", response_model=LedgerStatement)
async def ledger_statement(party: str, pid: str):
    return await _ledger_statement(party, pid)


@router.get("/ledgers/{party}/{pid}/statement.pdf")
async def ledger_statement_pdf(party: str, pid: str):
    st = await _ledger_statement(party, pid)
    return _pdf(ledger_pdf((await _shop()).model_dump(), st.model_dump()), _file_name("Statement", st.name))


@router.post("/ledger-heads", response_model=LedgerHead)
async def create_head(body: LedgerHeadCreate):
    name = body.name.strip()
    if await db.ledger_heads.find_one({"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}, "kind": body.kind}):
        raise HTTPException(409, f"{name} already exists")
    h = LedgerHead(name=name, kind=body.kind, phone=body.phone.strip(), opening_balance=body.opening_balance)
    await db.ledger_heads.insert_one(h.model_dump())
    return h


@router.post("/ledger-heads/{head_id}/entries", response_model=LedgerEntry)
async def add_entry(head_id: str, body: LedgerEntryCreate):
    if not await db.ledger_heads.find_one({"id": head_id}):
        raise HTTPException(404, "Ledger head not found")
    e = LedgerEntry(head_id=head_id, type=body.type, amount=round(body.amount, 2), notes=body.notes.strip(),
                    created_at=_when(body.date))
    await db.ledger_entries.insert_one(e.model_dump())
    return e


@router.post("/ledger-entries/{entry_id}/void", response_model=LedgerEntry)
async def void_entry(entry_id: str):
    doc = await db.ledger_entries.find_one_and_update({"id": entry_id, "voided": False}, {"$set": {"voided": True}},
                                                      projection={"_id": 0})
    if not doc:
        raise HTTPException(400, "Entry not found or already cancelled")
    doc["voided"] = True
    doc["created_at"] = _aware(doc["created_at"])
    return LedgerEntry(**doc)
