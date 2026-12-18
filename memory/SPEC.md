# Shadow Tracker — SPEC

Garment production inventory tracker. Tracks fabric (meters) in the factory and pieces
of each lot through: Cutting → Fabrication → Cast → Pressing → Shop.

## Access
- Clerk (Emergent-managed) email + password. Routes /sign-in, /sign-up.
- Single owner: the FIRST account that signs in claims ownership (doc `app_owner.id = owner-preview|owner-live`).
  If `ADMIN_EMAIL` env is set, only a verified matching email can claim. Every other account gets 403 → "This workspace is private" screen.
- All /api routes in routers/production.py require the owner (`lib/owner.py::require_owner`).
- Tests: after testing, delete `app_owner` docs so the real owner can claim (`db.app_owner.delete_many({})`).

## Data model v2 — batch codes (backend/models/production.py ↔ frontend/src/lib/types.ts)
- fabrics = fabric BATCHES: id, batch_no (unique, auto PREFIX-NN from name initials, editable), name, total/available meters, supplier. Every purchase = new batch.
- workers: id, name, code, role cutting|fabrication|cast, active. Auto codes CT-NN / F-NN / CA-NN (editable, unique per role). current_pieces computed.
- lots (cutting jobs): cut_no auto global C-NN (counters.cut_no), batch_id/batch_no, cutter, meters_used, status cutting→cut, sizes/total_pieces entered later via POST /lots/{id}/pieces.
- stock_units: pieces of a lot in one department under one full code. Unique (lot_id, full_code, department).
  full_code = batch_no/cut_no[/fab_code][/cast_code], e.g. SHA-01/C-03/F-02/CA-01.
- movements: type purchase|cut|pieces|move, cut_no, batch_no, from_code/to_code, worker_name, qty, left_at_from.
- migrate_v2.py converted the owner's earlier data (SAT-01/C-01, TWI-01/C-02; no fabricator codes on old stock).

## Key rules
- Move: POST /stock-units/{id}/move {quantity, worker_id}. Next department only. Into fabrication requires a fabrication worker (adds fab code); into cast requires a cast worker (adds cast code). Shortfall stays at the sending unit. Same code arriving again merges.
- Sizes only at cutting.

## Endpoints
GET /api/me; GET/POST /api/workers, PATCH /api/workers/{id}, GET /api/workers/next-code?role=;
GET /api/fabrics, GET /api/fabrics/next-batch-no?name=, POST /api/fabrics/purchase; GET/POST /api/lots, POST /api/lots/{id}/pieces;
GET /api/stock-units, POST /api/stock-units/{id}/move; GET /api/movements?lot_id=; GET /api/dashboard; GET/DELETE /api/sample-data

## Pages
/ overview, /lots (lot cards + unit table w/ Move), /fabrics (batches), /team (3 role lists), /history, /reports

## Reports (routers/reports.py)
- Daily summary email (Emergent managed email, sender name "Shadow Tracker") to the owner's email (app_owner.email).
  Cron `.emergent/crons.yml` daily-summary: 20:00 Asia/Kolkata → POST /api/cron/daily-summary (Bearer WEBHOOK_CRON_SECRET, idempotent by X-Webhook-Id in cron_runs).
  Content: today's movements (APP_TZ day) + stock per item per department + fabric meters.
- GET/PUT /api/reports/summary-settings {enabled}; POST /api/reports/send-summary-now (1/min rate limit).
- GET /api/reports/export.xlsx — sheets: Department Stock, Lots, Batch Codes, Fabric, Movement History.
- Frontend /reports page; Download Excel also on /history.

## v3 additions
- Shop sales: POST /api/stock-units/{id}/sell {quantity, notes} (shop units only) → movement type "sale", lots.sold += qty. Dashboard sold_pieces KPI.
- Undo: POST /api/movements/{id}/undo for move | sale | pieces. Marks original undone=true, logs a type "undo" movement. Move undo needs the pieces still at the destination (else 400 "undo the later moves first"); pieces undo only if nothing left Cutting (lot back to status cutting).
- People report: GET /api/reports/workers?role=fabrication|cast → given, returned (moved to next dept), pending (still with them = shortfall), return_pct, pending_since, pending_codes. Excludes undone moves. Shown on /reports.
- Bundle tags: GET /api/tags?movement_id=&unit_ids=a,b → printable slips at /print/tags?movement=ID or ?units=ids (outside AppShell). Move response is now MoveResult {unit, movement_id}; toast offers "Print tag".

## v4 additions
- Piece-rate pay: workers.rate (₹/pc, fabrication & cast). Each move OUT of fabrication/cast stores pay_worker_id + pay_rate (rate at that moment). Earned = Σ returned qty × saved rate (older moves fall back to current rate); undone moves excluded.
- payments collection {id, worker_id, worker_name, worker_code, amount>0, notes, voided}. GET /api/payments/summary?role=, GET /api/payments, POST /api/payments, POST /api/payments/{id}/void (soft cancel). Page /payments.
- Overdue alert: settings.daily_summary.overdue_days (default 7, 1–365) via PUT /api/reports/summary-settings {overdue_days}. Worker report rows gain overdue_pieces/overdue_codes (pieces at a unit whose first arrival is older than N days). Daily email shows a red "Overdue" block when any exist.

## v5 additions
- Vendors: collection vendors {id, name}; GET/POST /api/vendors (409 on duplicate name, case-insensitive). Seeded real vendors: Shan, Kamal.
- Fabric batch: vendor_id + supplier (= vendor name), optional rate_per_meter (₹/m). Purchase body {name, meters, batch_no?, vendor_id?, rate_per_meter?}.
- /fabrics page is a single searchable/sortable table of all batches (vendor + status filters, totals). The old "fabric in & out" list was removed.
- Department pages /department/:dept (cutting|fabrication|cast|pressing|shop): stock units in that dept with Move/Sell/Tag; cutting shows "cutting in progress" lots with Enter pieces. Sidebar "Departments" group; dashboard dept cards link here.

## v6 additions
- Vendor report: GET /api/vendors/report?month=YYYY-MM (APP_TZ month) → per vendor month_batches/meters/value/unpriced/priced_meters + all-time total_value, paid, balance (owed = value of priced batches − payments). Page /vendors (month picker, add vendor, Pay, history with Cancel).
- Vendor payments: vendor_payments {id, vendor_id, vendor_name, amount, notes, voided}; GET/POST /api/vendor-payments, POST /api/vendor-payments/{id}/void.
- Bulk fabric entry: POST /api/fabrics/purchase-bulk {rows:[FabricPurchaseCreate]} (≤200; validates all rows first — vendor exists, batch_no unique incl. within request; nothing saved on error). Page /fabrics/bulk (10 rows, add 10 more, copy-down, auto batch no).

## v7 additions — Shop billing, customers, live sync
- Live sync between devices: TanStack Query default refetchInterval 4s + refetch on focus (lib/queryClient.ts); "Live" pill in header. Same owner login on every device.
- One shop, one bill book (no Shop 1/Shop 2). Shop "Sell" buttons now open /bills/new?unit=<id>; old direct-sell dialog removed (endpoint still exists).
- Customers {id,name,phone,opening_balance}; closing = opening + active bills − active receipts. GET/POST /api/customers, PATCH /api/customers/{id}. Page /customers.
- Money accounts (receiving accounts) GET/POST/PATCH /api/money-accounts; two samples auto-created "Shop UPI (rename me)", "Owner Bank (rename me)".
- Bills: POST /api/bills {customer_id, items:[{unit_id,quantity,rate}], payment:{amount,mode,account_id,vendor_id,notes}} — rate typed manually; takes stock from shop units atomically (409 if another device sold it first); bill_no B-NN; sale movements carry bill_id (cannot be undone individually). POST /api/bills/{id}/cancel returns pieces to shop and voids receipts. Pages /bills, /bills/new.
- Payment modes: upi | cash | bank | creditor. upi/bank need a money account; creditor = customer paid one of our fabric vendors directly → also creates a vendor_payment (reduces vendor owed). Receipts: GET /api/receipts, POST /api/customers/{id}/receipts (later payments), POST /api/receipts/{id}/void.

## v8 additions — bill PDFs, statements, collection email
- Shop details (bill header): GET/PUT /api/shop-settings {name, address, phone, gstin}; stored in settings {id:"shop"}; default name "Copper X Clothing System". "Bill header" dialog on /bills.
- PDFs (reportlab, bundled DejaVu font in backend/assets/fonts for ₹; lib/pdfs.py): GET /api/bills/{id}/pdf (A5 bill with current total balance due), GET /api/customers/{id}/statement.pdf (A4).
- Frontend PdfButtons: "PDF" downloads to device; "Share" (only where the browser can share files, i.e. phones) opens share sheet → WhatsApp. Toast after saving a bill has "Save PDF" action.
- Customer statement: GET /api/customers/{id}/statement → {customer, entries[date, kind bill|receipt, ref, description, debit, credit, running balance]} starting from opening balance. Page /customers/:id/statement.
- Daily summary email now has "Today's bills & collection": bills count/billed/received, received grouped by mode + account, list of today's bills.

## v9 additions — split payments, ledgers, menu tabs, tag sheets
- Bill PDF shows item name only (no internal batch code).
- Split payments: BillCreate.payments: PaymentIn[] (0..8 parts, each upi/cash/bank/creditor with its own account/vendor); one Receipt per part; Bill.paid_by: PaidPart[] {mode, account_name, amount}. POST /api/customers/{id}/receipts body ReceiveCreate {payments: PaymentIn[], notes} → Receipt[]. Frontend SplitPayments component (components/PaymentFields.tsx).
- Ledgers (routers/ledgers.py, models/ledgers.py): GET /api/ledgers → debtors (customers + debtor heads) & creditors (vendors: fabric value with rate − vendor payments; fabricators/cast: returns × rate − payments; creditor heads). GET /api/ledgers/{customer|vendor|worker|head}/{id}/statement (+ .pdf) with opening, lines (plus/minus/running balance), closing. Heads: POST /api/ledger-heads {name, kind debtor|creditor, phone, opening_balance}; POST /api/ledger-heads/{id}/entries {type charge|payment, amount, notes}; POST /api/ledger-entries/{id}/void. Pages /ledgers, /ledgers/:party/:id.
- Menu: sidebar tabs Shop (Bills, Customers, Debtors & Creditors, Shop Stock; header "New Bill") / Production (Overview, Lots, Fabric, Vendors, Team, Payments, History, Reports, Cutting..Pressing). Tab derived from URL.
- Print tags: choose which tags (checkboxes) and tags per A4 page (1/2/4/6/8); each page printed as its own sheet.

## v10 additions — overdue customers, shop low stock, dated payments
- GET /api/today → {date} (APP_TZ). Payment date: optional `date` (YYYY-MM-DD, not future; empty/today = now, past = 12:00 local) on ReceiveCreate, VendorPaymentCreate, PaymentCreate (fabricators), LedgerEntryCreate → stored as created_at. Frontend PaidDateField.
- Overdue: GET /api/customers/overdue?days=30 → [{customer_id, name, phone, balance, overdue_amount, oldest_unpaid, days}]; payments clear oldest charges first (opening balance dated at customer creation, then bills). Section on /customers with 15/30/60/90 toggle + statement PDF per row.
- Low stock: GET /api/shop/low-stock → {default_threshold (20), items[{item_name, shop, pressing, threshold, low}]}; PUT /api/shop/low-stock {item_name ("" = default), threshold (0 = off)}; stored in settings {id:"low_stock", default_threshold, thresholds{item: n}}. LowStockPanel on /department/shop.

## v11 — bills without codes
- New bill picks items by NAME only (shop stock grouped by item_name, total pcs); frontend splits the quantity across that item's shop units oldest-first into BillItemIn[] (backend unchanged). Bills list, bill PDF and statement merge lines with the same item+rate (merged_items in routers/billing.py). Money-received amount inputs enlarged.
