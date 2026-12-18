"""PDF rendering for shop bills and customer statements (reportlab + bundled DejaVu font for the ₹ sign)."""

import io
import os
from datetime import datetime
from zoneinfo import ZoneInfo

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, A5
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

_FONT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "fonts")
pdfmetrics.registerFont(TTFont("DV", os.path.join(_FONT_DIR, "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DVB", os.path.join(_FONT_DIR, "DejaVuSans-Bold.ttf")))

INK = colors.HexColor("#121826")
MUTED = colors.HexColor("#64748B")
LINE = colors.HexColor("#CBD5E1")
SOFT = colors.HexColor("#F1F5F9")
MODE = {"upi": "UPI", "cash": "Cash", "bank": "Bank transfer", "creditor": "Creditor's account"}

S = {
    "shop": ParagraphStyle("shop", fontName="DVB", fontSize=16, leading=20, textColor=INK),
    "small": ParagraphStyle("small", fontName="DV", fontSize=8, leading=11, textColor=MUTED),
    "body": ParagraphStyle("body", fontName="DV", fontSize=9, leading=12, textColor=INK),
    "bold": ParagraphStyle("bold", fontName="DVB", fontSize=9, leading=12, textColor=INK),
    "right": ParagraphStyle("right", fontName="DV", fontSize=9, leading=12, textColor=INK, alignment=2),
    "title": ParagraphStyle("title", fontName="DVB", fontSize=11, leading=14, textColor=INK, alignment=2),
}


def rs(x: float) -> str:
    s = f"{abs(x):,.2f}".removesuffix(".00")
    return f"{'-' if x < 0 else ''}₹{s}"


def _local(dt: datetime) -> datetime:
    return dt.astimezone(ZoneInfo(os.environ.get("APP_TZ", "UTC")))


def _esc(s: str) -> str:
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _header(shop: dict, title: str, sub: str, width: float) -> Table:
    left = [Paragraph(_esc(shop.get("name") or ""), S["shop"])]
    for line in (shop.get("address"), shop.get("phone") and f"Phone: {shop['phone']}", shop.get("gstin") and f"GSTIN: {shop['gstin']}"):
        if line:
            left.append(Paragraph(_esc(line), S["small"]))
    right = [Paragraph(_esc(title), S["title"]), Paragraph(_esc(sub), ParagraphStyle("r", parent=S["small"], alignment=2))]
    t = Table([[left, right]], colWidths=[width * 0.62, width * 0.38])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEBELOW", (0, 0), (-1, 0), 1.2, INK),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    return t


def _grid(rows: list[list], widths: list[float], money_cols: tuple[int, ...], total_rows: int = 0) -> Table:
    t = Table(rows, colWidths=widths, repeatRows=1)
    style = [
        ("FONT", (0, 0), (-1, -1), "DV", 9), ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ("FONT", (0, 0), (-1, 0), "DVB", 8), ("TEXTCOLOR", (0, 0), (-1, 0), MUTED), ("BACKGROUND", (0, 0), (-1, 0), SOFT),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    for c in money_cols:
        style.append(("ALIGN", (c, 0), (c, -1), "RIGHT"))
    if total_rows:
        style += [("FONT", (0, -total_rows), (-1, -1), "DVB", 9), ("LINEABOVE", (0, -total_rows), (-1, -total_rows), 1, INK)]
    t.setStyle(TableStyle(style))
    return t


def bill_pdf(shop: dict, bill: dict, balance_after: float) -> bytes:
    buf = io.BytesIO()
    margin = 12 * mm
    doc = SimpleDocTemplate(buf, pagesize=A5, leftMargin=margin, rightMargin=margin, topMargin=margin, bottomMargin=margin,
                            title=f"Bill {bill['bill_no']}", author=shop.get("name", ""))
    w = A5[0] - 2 * margin
    when = _local(bill["created_at"]).strftime("%d %b %Y, %I:%M %p")
    story = [_header(shop, f"BILL {bill['bill_no']}" + (" (CANCELLED)" if bill.get("cancelled") else ""), when, w), Spacer(1, 8)]
    story.append(Paragraph(f"Bill to: <font name='DVB'>{_esc(bill['customer_name'])}</font>", S["body"]))
    story.append(Spacer(1, 8))
    rows = [["#", "Item", "Pcs", "Rate", "Amount"]]
    for i, it in enumerate(bill["items"], 1):
        rows.append([str(i), Paragraph(_esc(it["item_name"]), S["body"]),
                     f"{it['quantity']:,}", rs(it["rate"]), rs(it["amount"])])
    rows.append(["", "Total", f"{bill['total_pieces']:,}", "", rs(bill["total"])])
    story.append(_grid(rows, [w * 0.07, w * 0.43, w * 0.12, w * 0.17, w * 0.21], (2, 3, 4), total_rows=1))
    story.append(Spacer(1, 10))
    parts = bill.get("paid_by") or ([{"mode": bill.get("mode"), "account_name": bill.get("account_name", ""), "amount": bill["received"]}]
                                    if bill.get("received") else [])
    summary = [["Bill total", rs(bill["total"])]]
    summary += [[f"Received · {MODE.get(x['mode'], '')}" + (f" ({x['account_name']})" if x.get("account_name") and x["mode"] != "cash" else ""),
                 rs(x["amount"])] for x in parts] or [["Received", "On credit"]]
    if len(parts) > 1:
        summary.append(["Total received", rs(bill.get("received", 0))])
    summary.append(["Total balance due", rs(balance_after)])
    st = Table(summary, colWidths=[w * 0.6, w * 0.4])
    st.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "DV", 9), ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                            ("TEXTCOLOR", (0, 0), (0, -1), MUTED), ("FONT", (0, -1), (-1, -1), "DVB", 10),
                            ("LINEABOVE", (0, -1), (-1, -1), 0.8, INK), ("TOPPADDING", (0, 0), (-1, -1), 3)]))
    story.append(st)
    if bill.get("notes"):
        story += [Spacer(1, 6), Paragraph(f"Note: {_esc(bill['notes'])}", S["small"])]
    story += [Spacer(1, 16), Paragraph("Thank you for your business.", S["small"])]
    doc.build(story)
    return buf.getvalue()


def statement_pdf(shop: dict, cust: dict, entries: list[dict]) -> bytes:
    buf = io.BytesIO()
    margin = 14 * mm
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=margin, rightMargin=margin, topMargin=margin, bottomMargin=margin,
                            title=f"Statement {cust['name']}", author=shop.get("name", ""))
    w = A4[0] - 2 * margin
    today = _local(datetime.now().astimezone()).strftime("%d %b %Y")
    story = [_header(shop, "ACCOUNT STATEMENT", f"As on {today}", w), Spacer(1, 8),
             Paragraph(f"Customer: <font name='DVB'>{_esc(cust['name'])}</font>" + (f" · {_esc(cust['phone'])}" if cust.get("phone") else ""), S["body"]),
             Spacer(1, 8)]
    rows = [["Date", "Ref", "Details", "Bill (+)", "Received (−)", "Balance"],
            ["", "", "Opening balance", "", "", rs(cust["opening_balance"])]]
    for e in entries:
        rows.append([_local(e["date"]).strftime("%d %b %Y"), e["ref"], Paragraph(_esc(e["description"]), S["body"]),
                     rs(e["debit"]) if e["debit"] else "", rs(e["credit"]) if e["credit"] else "", rs(e["balance"])])
    rows.append(["", "", "Closing balance", rs(cust["billed"]), rs(cust["received"]), rs(cust["closing_balance"])])
    story.append(_grid(rows, [w * 0.13, w * 0.09, w * 0.38, w * 0.13, w * 0.14, w * 0.13], (3, 4, 5), total_rows=1))
    doc.build(story)
    return buf.getvalue()


def ledger_pdf(shop: dict, st: dict) -> bytes:
    """Generic debtor/creditor statement: opening, dated lines with +/− and running balance, closing."""
    buf = io.BytesIO()
    margin = 14 * mm
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=margin, rightMargin=margin, topMargin=margin, bottomMargin=margin,
                            title=f"Statement {st['name']}", author=shop.get("name", ""))
    w = A4[0] - 2 * margin
    today = _local(datetime.now().astimezone()).strftime("%d %b %Y")
    kind = "DEBTOR" if st["kind"] == "debtor" else "CREDITOR"
    story = [_header(shop, f"{kind} STATEMENT", f"As on {today}", w), Spacer(1, 8),
             Paragraph(f"<font name='DVB'>{_esc(st['name'])}</font>" + (f" · {_esc(st['subtitle'])}" if st.get("subtitle") else ""), S["body"]),
             Spacer(1, 8)]
    rows = [["Date", "Ref", "Details", f"{st['plus_label']} (+)", f"{st['minus_label']} (−)", "Balance"],
            ["", "", "Opening balance", "", "", rs(st["opening_balance"])]]
    for e in st["lines"]:
        rows.append([_local(e["date"]).strftime("%d %b %Y"), Paragraph(_esc(e["ref"]), S["body"]), Paragraph(_esc(e["description"]), S["body"]),
                     rs(e["plus"]) if e["plus"] else "", rs(e["minus"]) if e["minus"] else "", rs(e["balance"])])
    rows.append(["", "", "Closing balance", rs(st["total_plus"]), rs(st["total_minus"]), rs(st["closing_balance"])])
    story.append(_grid(rows, [w * 0.13, w * 0.11, w * 0.36, w * 0.13, w * 0.14, w * 0.13], (3, 4, 5), total_rows=1))
    note = "Balance = amount they owe you." if st["kind"] == "debtor" else "Balance = amount you owe them."
    story += [Spacer(1, 6), Paragraph(note, S["small"])]
    doc.build(story)
    return buf.getvalue()
