"""Daily summary email (owner only) and Excel export."""

import hmac
import io
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from html import escape
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from pymongo.errors import DuplicateKeyError

from emailer import EMAIL_FROM_NAME, send_email
from lib.db import db
from lib.dates import today_iso
from lib.owner import OWNER_DOC_ID, require_owner
from models.production import DEPARTMENTS
from routers.production import _lot_views, stock_by_item, worker_report
from models.reports import SendSummaryResult, SummarySettings, SummarySettingsUpdate

logger = logging.getLogger(__name__)
owner_router = APIRouter(dependencies=[Depends(require_owner)])
cron_router = APIRouter()

SEND_TIME = "20:00"
LABEL = {"sold": "Sold", "factory": "Factory", "cutting": "Cutting", "fabrication": "Fabrication", "cast": "Cast",
         "pressing": "Pressing", "shop": "Shop"}
_last_manual_send: dict[str, float] = {}


def _tz() -> str:
    return os.environ.get("APP_TZ", "UTC")


def _app_url() -> str:
    url = (os.environ.get("APP_URL") or "").strip().rstrip("/")
    return url if url.startswith("https://") else ""


def _n(x: float) -> str:
    return f"{x:,.2f}".rstrip("0").rstrip(".")


async def _stock_rows() -> list[tuple[str, dict[str, int]]]:
    return [(r.item_name, r.stock) for r in await stock_by_item()]


async def _day_movements(day: str) -> list[dict]:
    start_local = datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=ZoneInfo(_tz()))
    start = start_local.astimezone(timezone.utc)
    end = (start_local + timedelta(days=1)).astimezone(timezone.utc)
    return await db.movements.find({"created_at": {"$gte": start, "$lt": end}}, {"_id": 0}).sort("created_at", 1).to_list(5000)


def _day_range(day: str) -> tuple[datetime, datetime]:
    start_local = datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=ZoneInfo(_tz()))
    return start_local.astimezone(timezone.utc), (start_local + timedelta(days=1)).astimezone(timezone.utc)


MODE_LABEL = {"upi": "UPI", "cash": "Cash", "bank": "Bank transfer", "creditor": "Creditor's account"}


async def _collection_html(day: str, td: str, tdr: str, th: str, thr: str) -> str:
    start, end = _day_range(day)
    rng = {"$gte": start, "$lt": end}
    bills = await db.bills.find({"created_at": rng, "cancelled": False}, {"_id": 0}).sort("created_at", 1).to_list(5000)
    receipts = await db.receipts.find({"created_at": rng, "voided": False}, {"_id": 0}).to_list(5000)
    if not bills and not receipts:
        return ('<h3 style="font-size:15px;color:#121826;margin:16px 0 8px">Today\'s bills &amp; collection</h3>'
                '<p style="font-size:13px;color:#4B5563">No bills or money received today.</p>')
    billed = sum(b["total"] for b in bills)
    got = sum(r["amount"] for r in receipts)
    by: dict[tuple[str, str], float] = {}
    for r in receipts:
        k = (MODE_LABEL.get(r["mode"], r["mode"]), r.get("account_name") or "")
        by[k] = by.get(k, 0) + r["amount"]
    by_rows = "".join(f"<tr><td {td}>{escape(m)}</td><td {td}>{escape(a) or '—'}</td><td {tdr}>&#8377;{_n(v)}</td></tr>"
                      for (m, a), v in sorted(by.items()))
    by_html = (f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
               f"<tr><th {th}>Received by</th><th {th}>Account</th><th {thr}>Amount</th></tr>{by_rows}"
               f"<tr><td {td}><strong>Total received</strong></td><td {td}></td><td {tdr}><strong>&#8377;{_n(got)}</strong></td></tr></table>") if by else ""
    bill_rows = "".join(
        f"<tr><td {td}><strong>{escape(b['bill_no'])}</strong> {escape(b['customer_name'])}</td>"
        f"<td {tdr}>{_n(b['total_pieces'])}</td><td {tdr}>&#8377;{_n(b['total'])}</td><td {tdr}>&#8377;{_n(b.get('received', 0))}</td></tr>"
        for b in bills)
    bills_html = (f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:10px">'
                  f"<tr><th {th}>Bill / Customer</th><th {thr}>Pcs</th><th {thr}>Total</th><th {thr}>Received</th></tr>{bill_rows}</table>") if bills else ""
    return (f'<h3 style="font-size:15px;color:#121826;margin:16px 0 8px">Today\'s bills &amp; collection</h3>'
            f'<p style="font-size:13px;color:#121826;margin:0 0 8px">{len(bills)} bills &middot; <strong>&#8377;{_n(billed)} billed</strong>'
            f' &middot; <strong>&#8377;{_n(got)} received</strong></p>{by_html}{bills_html}')


async def build_summary_html(day: str) -> tuple[str, str]:
    moves = await _day_movements(day)
    rows = await _stock_rows()
    fabrics = await db.fabrics.find({}, {"_id": 0}).sort("name", 1).to_list(1000)

    td = 'style="padding:6px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#121826"'
    tdr = 'style="padding:6px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#121826;text-align:right;font-family:Courier New,monospace"'
    th = 'style="padding:6px 10px;background:#F1F5F9;font-size:12px;color:#475569;text-align:left"'
    thr = 'style="padding:6px 10px;background:#F1F5F9;font-size:12px;color:#475569;text-align:right"'

    moved_total = sum(int(m["quantity"]) for m in moves if m["type"] == "move" and not m.get("undone"))
    sold_total = sum(int(m["quantity"]) for m in moves if m["type"] == "sale" and not m.get("undone"))
    if moves:
        mv_rows = "".join(
            f"<tr><td {td}>{escape(m.get('to_code') or m.get('cut_no') or '—')}<br>{escape(m['item_name'])}{(' · ' + escape(m['worker_name'])) if m.get('worker_name') else ''}</td>"
            f"<td {td}>{escape(LABEL.get(m.get('from_department') or '', '—'))} &rarr; {escape(LABEL.get(m.get('to_department') or '', '—'))}</td>"
            f"<td {tdr}>{_n(m['quantity'])} {escape(m['unit'])}</td>"
            f"<td {tdr}>{_n(m['left_at_from']) + ' left' if m.get('left_at_from') else '—'}</td></tr>"
            for m in moves
        )
        moves_html = (f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
                      f"<tr><th {th}>Batch code / Item</th><th {th}>Route</th><th {thr}>Qty</th><th {thr}>Left behind</th></tr>{mv_rows}</table>")
    else:
        moves_html = '<p style="font-size:13px;color:#4B5563">No movements were recorded today.</p>'

    head = "".join(f"<th {thr}>{LABEL[d]}</th>" for d in DEPARTMENTS)
    body = "".join(
        f"<tr><td {td}><strong>{escape(name)}</strong></td>" + "".join(f"<td {tdr}>{_n(s[d])}</td>" for d in DEPARTMENTS) + "</tr>"
        for name, s in rows
    )
    totals = "".join(f"<td {tdr}><strong>{_n(sum(s[d] for _, s in rows))}</strong></td>" for d in DEPARTMENTS)
    stock_html = (f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
                  f"<tr><th {th}>Item</th>{head}</tr>{body}<tr><td {td}><strong>Total</strong></td>{totals}</tr></table>")
    fabric_html = ", ".join(f"{escape(f.get('batch_no', ''))} {escape(f['name'])}: {_n(f['available_meters'])} m" for f in fabrics if f['available_meters'] > 0) or "None"

    collection_html = await _collection_html(day, td, tdr, th, thr)
    overdue_rows = [(role, r) for role in ("fabrication", "cast") for r in await worker_report(role) if r.overdue_pieces > 0]
    if overdue_rows:
        days = overdue_rows[0][1].overdue_days
        items = "".join(
            f"<tr><td {td}><strong>{escape(r.code)}</strong> {escape(r.name)}<br><span style=\"color:#64748B;font-size:11px\">"
            f"{'Fabrication' if role == 'fabrication' else 'Cast'}</span></td>"
            f"<td {tdr}><strong>{_n(r.overdue_pieces)}</strong></td>"
            f"<td {td}>{escape(', '.join(r.overdue_codes))}</td></tr>"
            for role, r in overdue_rows
        )
        overdue_html = (
            f'<div style="margin:0 0 20px;border:1px solid #FECDD3;background:#FFF1F2;border-radius:6px;padding:12px 14px">'
            f'<div style="font-size:15px;font-weight:bold;color:#9F1239;margin:0 0 8px">&#9888; Overdue: pieces kept longer than {days} days</div>'
            f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
            f"<tr><th {th}>Person</th><th {thr}>Pcs</th><th {th}>Codes (pcs, days)</th></tr>{items}</table></div>"
        )
    else:
        overdue_html = ""
    nice_day = datetime.strptime(day, "%Y-%m-%d").strftime("%d %b %Y")
    link = _app_url()
    link_html = (f'<p style="margin:20px 0 0"><a href="{escape(link)}" style="background:#2563EB;color:#FFFFFF;padding:10px 16px;'
                 f'border-radius:6px;text-decoration:none;font-size:13px">Open {escape(EMAIL_FROM_NAME)}</a></p>') if link else ""
    html = (
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8F9FA">'
        '<tr><td style="padding:24px;font-family:Arial,sans-serif">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px">'
        f'<tr><td style="padding:20px 24px;background:#0F172A;color:#F8FAFC;border-radius:8px 8px 0 0">'
        f'<div style="font-size:11px;letter-spacing:2px">{escape(EMAIL_FROM_NAME.upper())}</div>'
        f'<div style="font-size:20px;font-weight:bold;margin-top:6px">Daily summary &middot; {escape(nice_day)}</div></td></tr>'
        f'<tr><td style="padding:20px 24px">'
        f'<p style="font-size:14px;color:#121826;margin:0 0 16px">{len(moves)} entries today &middot; <strong>{_n(moved_total)} pcs moved</strong> between departments &middot; <strong>{_n(sold_total)} pcs sold</strong> at the shop.</p>'
        f'{overdue_html}{collection_html}<h3 style="font-size:15px;color:#121826;margin:16px 0 8px">Today\'s movements</h3>{moves_html}'
        f'<h3 style="font-size:15px;color:#121826;margin:24px 0 8px">Stock left in each department (pcs)</h3>{stock_html}'
        f'<p style="font-size:13px;color:#4B5563;margin:16px 0 0">Fabric in factory: {fabric_html}</p>'
        f'{link_html}</td></tr>'
        f'<tr><td style="padding:14px 24px;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B">'
        f'Sent by {escape(EMAIL_FROM_NAME)} to the workspace owner. Turn this off in the app under Reports.</td></tr>'
        '</table></td></tr></table>'
    )
    return f"{EMAIL_FROM_NAME} daily summary – {nice_day}", html


async def _settings_doc() -> dict:
    return await db.settings.find_one({"id": "daily_summary"}, {"_id": 0}) or {"id": "daily_summary", "enabled": True}


async def _owner_email() -> str:
    owner = await db.app_owner.find_one({"id": OWNER_DOC_ID}, {"_id": 0})
    return (owner or {}).get("email", "")


async def send_daily_summary(day: str, *, key_suffix: str = "") -> str:
    to = await _owner_email()
    if not to:
        raise HTTPException(409, "No owner email on file yet")
    subject, html = await build_summary_html(day)
    await send_email(to=[to], subject=subject, html=html, idempotency_key=f"daily-summary-{day}{key_suffix}")
    await db.settings.update_one({"id": "daily_summary"}, {"$set": {"last_sent_date": day}}, upsert=True)
    return to


# ---------- Owner routes ----------

@owner_router.get("/reports/summary-settings", response_model=SummarySettings)
async def get_summary_settings():
    s = await _settings_doc()
    return SummarySettings(enabled=s.get("enabled", True), recipient=await _owner_email(), send_time=SEND_TIME,
                           timezone=_tz(), last_sent_date=s.get("last_sent_date"), overdue_days=int(s.get("overdue_days", 7)))


@owner_router.put("/reports/summary-settings", response_model=SummarySettings)
async def update_summary_settings(body: SummarySettingsUpdate):
    upd = body.model_dump(exclude_none=True)
    if upd:
        await db.settings.update_one({"id": "daily_summary"}, {"$set": upd}, upsert=True)
    return await get_summary_settings()


@owner_router.post("/reports/send-summary-now", response_model=SendSummaryResult)
async def send_summary_now(owner: dict = Depends(require_owner)):
    now = time.monotonic()
    if now - _last_manual_send.get(owner["user_id"], -1e9) < 60:
        raise HTTPException(429, "Please wait a minute before sending another summary")
    _last_manual_send[owner["user_id"]] = now
    day = today_iso(_tz())
    to = await send_daily_summary(day, key_suffix=f"-manual-{int(time.time())}")
    return SendSummaryResult(status="sent", recipient=to, date=day)


@owner_router.get("/reports/export.xlsx")
async def export_excel():
    wb = Workbook()
    bold = Font(bold=True)
    fill = PatternFill("solid", fgColor="F1F5F9")

    def header(ws, cols: list[str]):
        ws.append(cols)
        for c in ws[1]:
            c.font, c.fill = bold, fill
        ws.freeze_panes = "A2"

    ws = wb.active
    ws.title = "Department Stock"
    header(ws, ["Item"] + [LABEL[d] for d in DEPARTMENTS] + ["Total"])
    rows = await _stock_rows()
    for name, s in rows:
        ws.append([name] + [s[d] for d in DEPARTMENTS] + [sum(s.values())])
    ws.append(["Total"] + [sum(s[d] for _, s in rows) for d in DEPARTMENTS] + [sum(sum(s.values()) for _, s in rows)])
    for c in ws[ws.max_row]:
        c.font = bold

    ws = wb.create_sheet("Lots")
    header(ws, ["Cut No", "Fabric batch", "Item", "Fabric", "Cutter", "Status", "Meters used", "Total pieces", "Sizes", "Started"]
           + [LABEL[d] for d in DEPARTMENTS])
    tz = ZoneInfo(_tz())
    for lot in await _lot_views({}):
        created = lot.created_at.astimezone(tz).strftime("%Y-%m-%d %H:%M")
        sizes = ", ".join(f"{s.size}: {s.count}" for s in lot.sizes)
        ws.append([lot.cut_no, lot.batch_no, lot.item_name, lot.fabric_name, lot.cutter_name,
                   "Cutting in progress" if lot.status == "cutting" else "Cut", lot.meters_used, lot.total_pieces, sizes, created]
                  + [lot.stock.get(d, 0) for d in DEPARTMENTS])

    ws = wb.create_sheet("Batch Codes")
    header(ws, ["Full batch code", "Item", "Department", "Pieces", "Fabric batch", "Cut No", "Fabricator", "Fab code", "Cast", "Cast code"])
    for u in await db.stock_units.find({"quantity": {"$gt": 0}}, {"_id": 0}).sort([("full_code", 1)]).to_list(50000):
        ws.append([u["full_code"], u["item_name"], LABEL[u["department"]], u["quantity"], u["batch_no"], u["cut_no"],
                   u.get("fab_name", ""), u.get("fab_code", ""), u.get("cast_name", ""), u.get("cast_code", "")])

    ws = wb.create_sheet("Fabric")
    header(ws, ["Batch No", "Date", "Fabric", "Vendor", "Rate (₹/m)", "Value (₹)", "Total bought (m)", "Available (m)", "Used (m)"])
    for f in await db.fabrics.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000):
        rate = f.get("rate_per_meter")
        ws.append([f.get("batch_no", ""), f["created_at"].replace(tzinfo=timezone.utc).astimezone(tz).strftime("%Y-%m-%d"), f["name"],
                   f.get("supplier", ""), rate, round(rate * f["total_meters"], 2) if rate else None, f["total_meters"], f["available_meters"], round(f["total_meters"] - f["available_meters"], 2)])

    ws = wb.create_sheet("Movement History")
    header(ws, ["Date & time", "Action", "Cut No", "Item", "From", "To", "From code", "To code", "Person", "Quantity", "Unit",
               "Available before", "Left behind", "Notes"])
    kinds = {"purchase": "Fabric bought", "cut": "Cutting started", "pieces": "Pieces entered", "move": "Moved", "sale": "Sold", "undo": "Undo"}
    for m in await db.movements.find({}, {"_id": 0}).sort("created_at", -1).to_list(20000):
        ws.append([
            m["created_at"].replace(tzinfo=timezone.utc).astimezone(tz).strftime("%Y-%m-%d %H:%M"),
            kinds.get(m["type"], m["type"]), m.get("cut_no") or "", m["item_name"],
            LABEL.get(m.get("from_department") or "", ""), LABEL.get(m.get("to_department") or "", ""),
            m.get("from_code") or "", m.get("to_code") or "", m.get("worker_name", "") + (" (undone)" if m.get("undone") else ""),
            m["quantity"], m["unit"], m.get("available_before"), m.get("left_at_from"), m.get("notes", ""),
        ])

    for sheet in wb.worksheets:
        for col in sheet.columns:
            width = max(len(str(c.value)) if c.value is not None else 0 for c in col)
            sheet.column_dimensions[col[0].column_letter].width = min(max(10, width + 2), 50)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    fname = f"shadow-tracker-{today_iso(_tz())}.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


# ---------- Cron ----------

async def _run_scheduled_summary():
    try:
        s = await _settings_doc()
        if not s.get("enabled", True):
            return
        day = today_iso(_tz())
        await send_daily_summary(day)
    except Exception:  # background task: log, never crash the worker
        logger.exception("Daily summary failed")


@cron_router.post("/cron/daily-summary")
async def cron_daily_summary(request: Request, background: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    if not secret or not token or not hmac.compare_digest(token.encode(), secret.encode()):
        raise HTTPException(401, "Unauthorized")
    try:
        envelope = await request.json()
    except ValueError:
        envelope = None
    if envelope is not None and not isinstance(envelope, dict):
        raise HTTPException(400, "Invalid body")
    run_id = request.headers.get("x-webhook-id") or (envelope or {}).get("run_id")
    if not run_id:
        raise HTTPException(400, "Missing run id")
    try:
        await db.cron_runs.insert_one({"id": run_id, "name": "daily-summary", "created_at": datetime.now(timezone.utc)})
    except DuplicateKeyError:
        return {"status": "duplicate"}
    background.add_task(_run_scheduled_summary)
    return {"status": "accepted"}
