# Shadow Tracker — SPEC

Garment production inventory tracker. Tracks fabric (meters) in the factory and pieces
of each lot through: Cutting → Fabrication → Cast → Pressing → Shop.

## Access
- Clerk (Emergent-managed) email + password. Routes /sign-in, /sign-up.
- Single owner: the FIRST account that signs in claims ownership (doc `app_owner.id = owner-preview|owner-live`).
  If `ADMIN_EMAIL` env is set, only a verified matching email can claim. Every other account gets 403 → "This workspace is private" screen.
- All /api routes in routers/production.py require the owner (`lib/owner.py::require_owner`).
- Tests: after testing, delete `app_owner` docs so the real owner can claim (`db.app_owner.delete_many({})`).

## Data model (backend/models/production.py ↔ frontend/src/lib/types.ts)
- fabrics: id, name, total_meters, available_meters
- lots: id, lot_number (e.g. SHA-001), item_name, fabric_id/name, meters_used, total_pieces, sizes[{size,count}], stock{cutting,fabrication,cast,pressing,shop}
- movements: type purchase|cut|move, lot ref, from/to dept, quantity, unit (m|pcs), available_before, left_at_from, notes
- Sample docs carry `sample: true`; DELETE /api/sample-data removes them.

## Key rules
- Buy fabric: same name (case-insensitive) adds meters to existing fabric.
- Cut lot: consumes meters (≤ available), sizes entered manually, total = sum of sizes; stock starts at Cutting.
- Move: from a department to the NEXT one only; quantity = pieces received; shortfall stays at the sending department. 400 if qty > stock.
- Sizes tracked only at cutting.

## Endpoints
GET /api/me, GET /api/fabrics, POST /api/fabrics/purchase, GET/POST /api/lots, POST /api/lots/{id}/move,
GET /api/movements?lot_id=, GET /api/dashboard, GET/DELETE /api/sample-data, GET /api/clerk/config

## Seed (backend/seed.py, runs only if no fabrics)
Shadow 500 m → SHA-001 900 pcs (M300/L350/XL250): fabrication 28, cast 2, pressing 570, shop 300.
Japanese 700 m (80 m left) → JAP-001 1100 pcs: fabrication 400, pressing 700.

## Reports (routers/reports.py)
- Daily summary email (Emergent managed email, sender name "Shadow Tracker") to the owner's email (app_owner.email).
  Cron `.emergent/crons.yml` daily-summary: 20:00 Asia/Kolkata → POST /api/cron/daily-summary (Bearer WEBHOOK_CRON_SECRET, idempotent by X-Webhook-Id in cron_runs).
  Content: today's movements (APP_TZ day) + stock per item per department + fabric meters.
- GET/PUT /api/reports/summary-settings {enabled}; POST /api/reports/send-summary-now (1/min rate limit).
- GET /api/reports/export.xlsx — sheets: Department Stock, Lots, Fabric, Movement History.
- Frontend /reports page; Download Excel also on /history.
