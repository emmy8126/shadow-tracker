"""Shop bills, customers (opening/closing balance), receipts and money accounts.

closing balance = opening_balance + total of active bills - active receipts.
A receipt in "creditor" mode means the customer paid one of our fabric vendors directly,
so it also records a vendor payment (reducing what we owe that vendor).
"""

import re
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pymongo.errors import DuplicateKeyError

from lib.db import db
from lib.dates import paid_on, today_iso
from lib.owner import require_owner
from models.billing import (
    LowStock, LowStockItem, LowStockUpdate, OverdueRow, Today,
    Bill, BillCreate, BillItem, Customer, CustomerCreate, CustomerUpdate, CustomerView,
    MoneyAccount, MoneyAccountCreate, PaidPart, PaymentIn, Receipt, ReceiveCreate, ShopSettings, ShopSettingsUpdate, Statement, StatementEntry,
)
from lib.pdfs import bill_pdf, statement_pdf
from models.production import Movement, VendorPayment, now_utc
from routers.production import _next_seq_code

router = APIRouter(dependencies=[Depends(require_owner)])


def _when(day: str):
    try:
        return paid_on(day)
    except ValueError as e:
        raise HTTPException(400, str(e) if "future" in str(e) else "Invalid date")
SAMPLE_ACCOUNTS = ["Shop UPI (rename me)", "Owner Bank (rename me)"]
MODE_LABEL = {"upi": "UPI", "cash": "Cash", "bank": "Bank transfer", "creditor": "Creditor's account"}


def _aware(doc: dict) -> dict:
    dt = doc.get("created_at")
    if dt is not None and dt.tzinfo is None:
        doc["created_at"] = dt.replace(tzinfo=timezone.utc)
    return doc


def merged_items(items: list[dict]) -> list[dict]:
    """Customer-facing bill lines: same item name + rate shown as one line (no production codes)."""
    out: dict[tuple, dict] = {}
    for i in items:
        k = (i["item_name"], i["rate"])
        e = out.setdefault(k, {"item_name": i["item_name"], "rate": i["rate"], "quantity": 0, "amount": 0.0})
        e["quantity"] += i["quantity"]
        e["amount"] = round(e["amount"] + i["amount"], 2)
    return list(out.values())


def _name_q(name: str) -> dict:
    return {"$regex": f"^{re.escape(name.strip())}$", "$options": "i"}


# ---------- Money accounts ----------

@router.get("/money-accounts", response_model=list[MoneyAccount])
async def list_accounts():
    if await db.money_accounts.count_documents({}) == 0:
        await db.money_accounts.insert_many([MoneyAccount(name=n).model_dump() for n in SAMPLE_ACCOUNTS])
    docs = await db.money_accounts.find({}, {"_id": 0}).sort("created_at", 1).to_list(500)
    return [MoneyAccount(**_aware(d)) for d in docs]


@router.post("/money-accounts", response_model=MoneyAccount)
async def create_account(body: MoneyAccountCreate):
    if await db.money_accounts.find_one({"name": _name_q(body.name)}):
        raise HTTPException(409, f"Account {body.name.strip()} already exists")
    a = MoneyAccount(name=body.name.strip())
    await db.money_accounts.insert_one(a.model_dump())
    return a


@router.patch("/money-accounts/{account_id}", response_model=MoneyAccount)
async def rename_account(account_id: str, body: MoneyAccountCreate):
    if await db.money_accounts.find_one({"name": _name_q(body.name), "id": {"$ne": account_id}}):
        raise HTTPException(409, f"Account {body.name.strip()} already exists")
    doc = await db.money_accounts.find_one_and_update(
        {"id": account_id}, {"$set": {"name": body.name.strip()}}, projection={"_id": 0}, return_document=True)
    if not doc:
        raise HTTPException(404, "Account not found")
    return MoneyAccount(**_aware(doc))


# ---------- Customers ----------

async def _customer_views(q: dict) -> list[CustomerView]:
    custs = await db.customers.find(q, {"_id": 0}).sort("name", 1).to_list(5000)
    ids = [c["id"] for c in custs]
    billed = {r["_id"]: r for r in await db.bills.aggregate([
        {"$match": {"customer_id": {"$in": ids}, "cancelled": False}},
        {"$group": {"_id": "$customer_id", "total": {"$sum": "$total"}, "n": {"$sum": 1}}}]).to_list(5000)}
    recv = {r["_id"]: r["total"] for r in await db.receipts.aggregate([
        {"$match": {"customer_id": {"$in": ids}, "voided": False}},
        {"$group": {"_id": "$customer_id", "total": {"$sum": "$amount"}}}]).to_list(5000)}
    out = []
    for c in custs:
        b = billed.get(c["id"], {})
        total, got = round(b.get("total", 0), 2), round(recv.get(c["id"], 0), 2)
        out.append(CustomerView(**_aware(c), billed=total, received=got, bills=b.get("n", 0),
                                closing_balance=round(c.get("opening_balance", 0) + total - got, 2)))
    return out


@router.get("/customers", response_model=list[CustomerView])
async def list_customers():
    return await _customer_views({})


@router.post("/customers", response_model=CustomerView)
async def create_customer(body: CustomerCreate):
    if await db.customers.find_one({"name": _name_q(body.name)}):
        raise HTTPException(409, f"Customer {body.name.strip()} already exists")
    c = Customer(name=body.name.strip(), phone=body.phone.strip(), opening_balance=body.opening_balance)
    await db.customers.insert_one(c.model_dump())
    return (await _customer_views({"id": c.id}))[0]


@router.patch("/customers/{customer_id}", response_model=CustomerView)
async def update_customer(customer_id: str, body: CustomerUpdate):
    changes = {k: (v.strip() if isinstance(v, str) else v) for k, v in body.model_dump(exclude_none=True).items()}
    if "name" in changes and await db.customers.find_one({"name": _name_q(changes["name"]), "id": {"$ne": customer_id}}):
        raise HTTPException(409, f"Customer {changes['name']} already exists")
    res = await db.customers.update_one({"id": customer_id}, {"$set": changes})
    if res.matched_count == 0:
        raise HTTPException(404, "Customer not found")
    if "name" in changes:
        for coll in (db.bills, db.receipts):
            await coll.update_many({"customer_id": customer_id}, {"$set": {"customer_name": changes["name"]}})
    return (await _customer_views({"id": customer_id}))[0]


# ---------- Receipts ----------

async def _record_receipt(cust: dict, pay: PaymentIn, bill: dict | None = None, notes: str = "", when=None) -> Receipt | None:
    when = when or now_utc()
    if pay.amount <= 0:
        return None
    account_name, account_id, vp_id = "", "", ""
    if pay.mode in ("upi", "bank"):
        acc = await db.money_accounts.find_one({"id": pay.account_id}, {"_id": 0})
        if not acc:
            raise HTTPException(400, "Choose which account the money came into")
        account_name, account_id = acc["name"], acc["id"]
    elif pay.mode == "creditor":
        v = await db.vendors.find_one({"id": pay.vendor_id}, {"_id": 0})
        if not v:
            raise HTTPException(400, "Choose which creditor (vendor) was paid")
        account_name, account_id = v["name"], v["id"]
        ref = f"bill {bill['bill_no']}" if bill else "a receipt"
        vp = VendorPayment(vendor_id=v["id"], vendor_name=v["name"], amount=pay.amount,
                           notes=f"Paid by customer {cust['name']} ({ref})", created_at=when)
        await db.vendor_payments.insert_one(vp.model_dump())
        vp_id = vp.id
    else:
        account_name = "Cash in hand"
    r = Receipt(customer_id=cust["id"], customer_name=cust["name"], bill_id=(bill or {}).get("id", ""),
                bill_no=(bill or {}).get("bill_no", ""), amount=pay.amount, mode=pay.mode, account_id=account_id,
                account_name=account_name, vendor_payment_id=vp_id, notes=(pay.notes or notes).strip(), created_at=when)
    await db.receipts.insert_one(r.model_dump())
    return r


async def _validate_payment(pay: PaymentIn) -> None:
    if pay.amount <= 0:
        return
    if pay.mode in ("upi", "bank") and not await db.money_accounts.find_one({"id": pay.account_id}):
        raise HTTPException(400, "Choose which account the money came into")
    if pay.mode == "creditor" and not await db.vendors.find_one({"id": pay.vendor_id}):
        raise HTTPException(400, "Choose which creditor (vendor) was paid")


@router.get("/receipts", response_model=list[Receipt])
async def list_receipts(customer_id: str = ""):
    q = {"customer_id": customer_id} if customer_id else {}
    docs = await db.receipts.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return [Receipt(**_aware(d)) for d in docs]


@router.post("/customers/{customer_id}/receipts", response_model=list[Receipt])
async def receive_payment(customer_id: str, body: ReceiveCreate) -> list[Receipt]:
    cust = await db.customers.find_one({"id": customer_id}, {"_id": 0})
    if not cust:
        raise HTTPException(404, "Customer not found")
    parts = [p for p in body.payments if p.amount > 0]
    if not parts:
        raise HTTPException(400, "Enter the amount received")
    when = _when(body.date)
    for p in parts:
        await _validate_payment(p)
    return [r for p in parts if (r := await _record_receipt(cust, p, notes=body.notes, when=when))]


async def _void_receipt(doc: dict) -> None:
    await db.receipts.update_one({"id": doc["id"]}, {"$set": {"voided": True}})
    if doc.get("vendor_payment_id"):
        await db.vendor_payments.update_one({"id": doc["vendor_payment_id"]}, {"$set": {"voided": True}})


@router.post("/receipts/{receipt_id}/void", response_model=Receipt)
async def void_receipt(receipt_id: str):
    doc = await db.receipts.find_one({"id": receipt_id, "voided": False}, {"_id": 0})
    if not doc:
        raise HTTPException(400, "Receipt not found or already cancelled")
    await _void_receipt(doc)
    doc["voided"] = True
    return Receipt(**_aware(doc))


# ---------- Bills ----------

@router.get("/bills", response_model=list[Bill])
async def list_bills(customer_id: str = ""):
    q = {"customer_id": customer_id} if customer_id else {}
    docs = await db.bills.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return [Bill(**_aware(d)) for d in docs]


@router.post("/bills", response_model=Bill)
async def create_bill(body: BillCreate):
    cust = await db.customers.find_one({"id": body.customer_id}, {"_id": 0})
    if not cust:
        raise HTTPException(400, "Choose a customer")
    parts = [p for p in body.payments if p.amount > 0]
    for p in parts:
        await _validate_payment(p)
    qty_by_unit: dict[str, int] = {}
    for it in body.items:
        qty_by_unit[it.unit_id] = qty_by_unit.get(it.unit_id, 0) + it.quantity
    units = {u["id"]: u for u in await db.stock_units.find({"id": {"$in": list(qty_by_unit)}}, {"_id": 0}).to_list(200)}
    for uid, q in qty_by_unit.items():
        u = units.get(uid)
        if not u or u["department"] != "shop":
            raise HTTPException(400, "Only pieces at the Shop can be billed")
        if u["quantity"] < q:
            raise HTTPException(400, f"Only {u['quantity']} pcs of {u['item_name']} ({u['full_code']}) at the Shop")
    taken: list[tuple[str, int]] = []
    for uid, q in qty_by_unit.items():
        res = await db.stock_units.update_one({"id": uid, "quantity": {"$gte": q}},
                                              {"$inc": {"quantity": -q}, "$set": {"updated_at": now_utc()}})
        if res.modified_count == 0:
            for t_uid, t_q in taken:
                await db.stock_units.update_one({"id": t_uid}, {"$inc": {"quantity": t_q}})
            u = units[uid]
            raise HTTPException(409, f"{u['item_name']} ({u['full_code']}) was just sold on another device — check the stock and try again")
        taken.append((uid, q))
    items = [BillItem(unit_id=it.unit_id, lot_id=units[it.unit_id]["lot_id"], full_code=units[it.unit_id]["full_code"],
                      item_name=units[it.unit_id]["item_name"], quantity=it.quantity, rate=it.rate,
                      amount=round(it.quantity * it.rate, 2)) for it in body.items]
    await db.bills.create_index("bill_no", unique=True)
    for _ in range(5):
        bill = Bill(bill_no=await _next_seq_code(db.bills, "bill_no", "B"), customer_id=cust["id"], customer_name=cust["name"],
                    items=items, total_pieces=sum(i.quantity for i in items), total=round(sum(i.amount for i in items), 2),
                    received=round(sum(p.amount for p in parts), 2), mode=parts[0].mode if parts else "cash",
                    notes=body.notes.strip())
        try:
            await db.bills.insert_one(bill.model_dump())
            break
        except DuplicateKeyError:
            continue
    else:
        raise HTTPException(409, "Could not number the bill, please try again")
    for i in items:
        u = units[i.unit_id]
        await db.lots.update_one({"id": u["lot_id"]}, {"$inc": {"sold": i.quantity}})
        await db.movements.insert_one(Movement(
            type="sale", lot_id=u["lot_id"], cut_no=u["cut_no"], batch_no=u["batch_no"], item_name=u["item_name"],
            from_department="shop", to_department="sold", from_code=u["full_code"], to_code=u["full_code"],
            quantity=i.quantity, unit="pcs", notes=f"Bill {bill.bill_no} · {cust['name']} @ ₹{i.rate:g}",
            bill_id=bill.id).model_dump())
    paid_by: list[PaidPart] = []
    for p in parts:
        r = await _record_receipt(cust, p, bill.model_dump())
        if r:
            paid_by.append(PaidPart(mode=r.mode, account_name=r.account_name, amount=r.amount))
    if paid_by:
        bill.paid_by = paid_by
        bill.account_name = ", ".join(x.account_name for x in paid_by)
        await db.bills.update_one({"id": bill.id}, {"$set": {"paid_by": [x.model_dump() for x in paid_by],
                                                             "account_name": bill.account_name}})
    return bill


@router.post("/bills/{bill_id}/cancel", response_model=Bill)
async def cancel_bill(bill_id: str):
    doc = await db.bills.find_one_and_update({"id": bill_id, "cancelled": False}, {"$set": {"cancelled": True}},
                                             projection={"_id": 0})
    if not doc:
        raise HTTPException(400, "Bill not found or already cancelled")
    for i in doc["items"]:
        await db.stock_units.update_one({"id": i["unit_id"]}, {"$inc": {"quantity": i["quantity"]}, "$set": {"updated_at": now_utc()}})
        await db.lots.update_one({"id": i["lot_id"]}, {"$inc": {"sold": -i["quantity"]}})
        u = await db.stock_units.find_one({"id": i["unit_id"]}, {"_id": 0}) or {}
        await db.movements.insert_one(Movement(
            type="undo", lot_id=i["lot_id"], cut_no=u.get("cut_no"), batch_no=u.get("batch_no"), item_name=i["item_name"],
            from_department="sold", to_department="shop", from_code=i["full_code"], to_code=i["full_code"],
            quantity=i["quantity"], unit="pcs", notes=f"Bill {doc['bill_no']} cancelled: pcs back to shop",
            bill_id=bill_id).model_dump())
    await db.movements.update_many({"bill_id": bill_id, "type": "sale"}, {"$set": {"undone": True}})
    for r in await db.receipts.find({"bill_id": bill_id, "voided": False}, {"_id": 0}).to_list(50):
        await _void_receipt(r)
    doc["cancelled"] = True
    return Bill(**_aware(doc))


# ---------- Shop details (bill header) ----------

async def _shop() -> ShopSettings:
    doc = await db.settings.find_one({"id": "shop"}, {"_id": 0}) or {}
    return ShopSettings(**{k: v for k, v in doc.items() if k != "id"})


@router.get("/shop-settings", response_model=ShopSettings)
async def get_shop_settings():
    return await _shop()


@router.put("/shop-settings", response_model=ShopSettings)
async def put_shop_settings(body: ShopSettingsUpdate):
    data = {k: v.strip() for k, v in body.model_dump().items()}
    await db.settings.update_one({"id": "shop"}, {"$set": data}, upsert=True)
    return ShopSettings(**data)


# ---------- Statement & PDFs ----------

def _file_name(*parts: str) -> str:
    return "-".join(re.sub(r"[^A-Za-z0-9]+", "-", p).strip("-") for p in parts if p) + ".pdf"


def _pdf(data: bytes, name: str) -> Response:
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


async def _statement(customer_id: str) -> Statement:
    views = await _customer_views({"id": customer_id})
    if not views:
        raise HTTPException(404, "Customer not found")
    cust = views[0]
    raw: list[tuple] = []
    for b in await db.bills.find({"customer_id": customer_id, "cancelled": False}, {"_id": 0}).to_list(5000):
        desc = ", ".join(f"{i['quantity']} pcs {i['item_name']} @ ₹{i['rate']:g}" for i in merged_items(b["items"]))
        raw.append((_aware(b)["created_at"], "bill", b["bill_no"], desc, b["total"], 0.0))
    for r in await db.receipts.find({"customer_id": customer_id, "voided": False}, {"_id": 0}).to_list(5000):
        desc = MODE_LABEL[r["mode"]] + (f" · {r['account_name']}" if r.get("account_name") else "")
        if r.get("notes"):
            desc += f" · {r['notes']}"
        raw.append((_aware(r)["created_at"], "receipt", r.get("bill_no") or "—", desc, 0.0, r["amount"]))
    raw.sort(key=lambda x: (x[0], x[1] == "receipt"))
    bal = cust.opening_balance
    entries = []
    for date, kind, ref, desc, debit, credit in raw:
        bal = round(bal + debit - credit, 2)
        entries.append(StatementEntry(date=date, kind=kind, ref=ref, description=desc, debit=debit, credit=credit, balance=bal))
    return Statement(customer=cust, entries=entries)


@router.get("/customers/{customer_id}/statement", response_model=Statement)
async def customer_statement(customer_id: str):
    return await _statement(customer_id)


@router.get("/customers/{customer_id}/statement.pdf")
async def customer_statement_pdf(customer_id: str):
    st = await _statement(customer_id)
    data = statement_pdf((await _shop()).model_dump(), st.customer.model_dump(), [e.model_dump() for e in st.entries])
    return _pdf(data, _file_name("Statement", st.customer.name))


@router.get("/bills/{bill_id}/pdf")
async def bill_pdf_download(bill_id: str):
    b = await db.bills.find_one({"id": bill_id}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Bill not found")
    views = await _customer_views({"id": b["customer_id"]})
    balance = views[0].closing_balance if views else 0
    data = bill_pdf((await _shop()).model_dump(), {**_aware(b), "items": merged_items(b["items"])}, balance)
    return _pdf(data, _file_name("Bill", b["bill_no"], b["customer_name"]))


# ---------- Today / overdue customers / shop low stock ----------

@router.get("/today", response_model=Today)
async def today():
    return Today(date=today_iso())


@router.get("/customers/overdue", response_model=list[OverdueRow])
async def overdue_customers(days: int = 30):
    """Money still owed from charges older than `days`. Payments clear the oldest charges first
    (opening balance, dated when the customer was added, then bills by date)."""
    from datetime import datetime, timedelta, timezone as tz
    cutoff = datetime.now(tz.utc) - timedelta(days=max(days, 0))
    out = []
    for c in await _customer_views({}):
        if c.closing_balance <= 0.009:
            continue
        charges = [(_aware({"created_at": c.created_at})["created_at"], c.opening_balance)] if c.opening_balance > 0 else []
        for b in await db.bills.find({"customer_id": c.id, "cancelled": False}, {"_id": 0, "created_at": 1, "total": 1}).to_list(5000):
            charges.append((_aware(b)["created_at"], b["total"]))
        charges.sort(key=lambda x: x[0])
        paid = c.received + max(-c.opening_balance, 0)
        overdue, oldest = 0.0, None
        for when, amt in charges:
            left = amt - min(paid, amt)
            paid = max(paid - amt, 0)
            if left > 0.009 and when < cutoff:
                overdue += left
                oldest = oldest or when
        if overdue > 0.009 and oldest:
            out.append(OverdueRow(customer_id=c.id, name=c.name, phone=c.phone, balance=c.closing_balance,
                                  overdue_amount=round(overdue, 2), oldest_unpaid=oldest,
                                  days=(datetime.now(tz.utc) - oldest).days))
    return sorted(out, key=lambda r: -r.overdue_amount)


DEFAULT_LOW = 20


def _key(name: str) -> str:
    return name.strip().replace(".", "_").replace("$", "_")


@router.get("/shop/low-stock", response_model=LowStock)
async def low_stock():
    from routers.production import stock_by_item
    cfg = await db.settings.find_one({"id": "low_stock"}, {"_id": 0}) or {}
    default = int(cfg.get("default_threshold", DEFAULT_LOW))
    per = cfg.get("thresholds", {})
    items = []
    for r in await stock_by_item():
        th = int(per.get(_key(r.item_name), default))
        shop = int(r.stock.get("shop", 0))
        items.append(LowStockItem(item_name=r.item_name, shop=shop, pressing=int(r.stock.get("pressing", 0)),
                                  threshold=th, low=th > 0 and shop < th))
    items.sort(key=lambda i: (not i.low, i.item_name))
    return LowStock(default_threshold=default, items=items)


@router.put("/shop/low-stock", response_model=LowStock)
async def set_low_stock(body: LowStockUpdate):
    if body.item_name.strip():
        await db.settings.update_one({"id": "low_stock"}, {"$set": {f"thresholds.{_key(body.item_name)}": body.threshold}}, upsert=True)
    else:
        await db.settings.update_one({"id": "low_stock"}, {"$set": {"default_threshold": body.threshold}}, upsert=True)
    return await low_stock()
