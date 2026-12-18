// Mirrors backend/models/production.py — keep in sync by hand.
export type Department = "cutting" | "fabrication" | "cast" | "pressing" | "shop";

export type WorkerRole = "cutting" | "fabrication" | "cast";

export interface Worker {
  id: string;
  name: string;
  code: string;
  role: WorkerRole;
  active: boolean;
  rate: number;
  current_pieces: number;
  created_at: string;
}

export interface WorkerCreate {
  name: string;
  role: WorkerRole;
  code: string;
  rate: number;
}

export interface WorkerUpdate {
  name?: string;
  code?: string;
  active?: boolean;
  rate?: number;
}

export interface NextCode {
  code: string;
}

export interface Fabric {
  id: string;
  batch_no: string;
  name: string;
  total_meters: number;
  available_meters: number;
  supplier: string;
  vendor_id: string;
  rate_per_meter: number | null;
  created_at: string;
}

export interface FabricPurchaseCreate {
  name: string;
  meters: number;
  batch_no: string;
  vendor_id: string;
  rate_per_meter: number | null;
  notes: string;
}

export interface Vendor {
  id: string;
  name: string;
  batches: number;
  meters: number;
  created_at: string;
}

export interface VendorCreate {
  name: string;
}

export interface FabricBulkCreate {
  rows: FabricPurchaseCreate[];
}

export interface VendorReportRow {
  vendor_id: string;
  name: string;
  month_batches: number;
  month_meters: number;
  month_value: number;
  month_unpriced: number;
  month_priced_meters: number;
  total_value: number;
  paid: number;
  balance: number;
}

export interface VendorPayment {
  id: string;
  vendor_id: string;
  vendor_name: string;
  amount: number;
  notes: string;
  voided: boolean;
  created_at: string;
}

export interface VendorPaymentCreate {
  vendor_id: string;
  amount: number;
  notes: string;
  date: string;
}

export interface SizeCount {
  size: string;
  count: number;
}

export interface StockUnit {
  id: string;
  lot_id: string;
  item_name: string;
  batch_no: string;
  cut_no: string;
  fab_code: string;
  fab_name: string;
  fab_worker_id: string;
  cast_code: string;
  cast_name: string;
  cast_worker_id: string;
  full_code: string;
  department: Department;
  quantity: number;
  updated_at: string;
}

export interface Lot {
  id: string;
  cut_no: string;
  batch_id: string;
  batch_no: string;
  fabric_name: string;
  item_name: string;
  cutter_id: string;
  cutter_name: string;
  meters_used: number;
  status: "cutting" | "cut";
  total_pieces: number;
  sold: number;
  sizes: SizeCount[];
  created_at: string;
  completed_at: string | null;
  stock: Record<Department, number>;
  units: StockUnit[];
}

export interface CutLotCreate {
  batch_id: string;
  cutter_id: string;
  meters_used: number;
  item_name: string;
  notes: string;
}

export interface PiecesCreate {
  sizes: SizeCount[];
}

export interface MoveCreate {
  quantity: number;
  worker_id: string;
  notes: string;
}

export interface Movement {
  bill_id: string;
  id: string;
  type: "purchase" | "cut" | "pieces" | "move" | "sale" | "undo";
  lot_id: string | null;
  cut_no: string | null;
  batch_no: string | null;
  item_name: string;
  from_department: string | null;
  to_department: string | null;
  from_code: string | null;
  to_code: string | null;
  worker_name: string;
  worker_id: string;
  pay_worker_id: string;
  pay_rate: number | null;
  quantity: number;
  unit: "pcs" | "m";
  available_before: number | null;
  left_at_from: number | null;
  notes: string;
  undone: boolean;
  undo_of: string | null;
  created_at: string;
}

export interface MoveResult {
  unit: StockUnit;
  movement_id: string;
}

export interface SellCreate {
  quantity: number;
  notes: string;
}

export interface Tag {
  full_code: string;
  item_name: string;
  department: string;
  quantity: number;
  batch_no: string;
  cut_no: string;
  fabric_name: string;
  cutter_name: string;
  fab_code: string;
  fab_name: string;
  cast_code: string;
  cast_name: string;
  sizes: SizeCount[];
  notes: string;
  date: string;
}

export interface WorkerReportRow {
  worker_id: string;
  name: string;
  code: string;
  active: boolean;
  given: number;
  returned: number;
  pending: number;
  return_pct: number;
  last_given: string | null;
  pending_since: string | null;
  pending_codes: string[];
  overdue_pieces: number;
  overdue_codes: string[];
  overdue_days: number;
}

export interface Payment {
  id: string;
  worker_id: string;
  worker_name: string;
  worker_code: string;
  amount: number;
  notes: string;
  voided: boolean;
  created_at: string;
}

export interface PaymentCreate {
  worker_id: string;
  amount: number;
  notes: string;
  date: string;
}

export interface PaymentSummaryRow {
  worker_id: string;
  name: string;
  code: string;
  role: string;
  active: boolean;
  rate: number;
  returned: number;
  earned: number;
  paid: number;
  balance: number;
}

export interface ItemStockRow {
  item_name: string;
  stock: Record<Department, number>;
  total: number;
}

export interface DepartmentItem {
  item_name: string;
  pieces: number;
}

export interface DepartmentSummary {
  department: Department;
  total: number;
  items: DepartmentItem[];
}

export interface Dashboard {
  fabric_meters: number;
  fabrics: Fabric[];
  in_process_pieces: number;
  shop_pieces: number;
  lot_count: number;
  cutting_in_progress: number;
  sold_pieces: number;
  departments: DepartmentSummary[];
  rows: ItemStockRow[];
  recent: Movement[];
}

export interface Me {
  is_owner: boolean;
  email: string;
}

export interface SummarySettings {
  enabled: boolean;
  recipient: string;
  send_time: string;
  timezone: string;
  last_sent_date: string | null;
  overdue_days: number;
}

export interface SummarySettingsUpdate {
  enabled?: boolean;
  overdue_days?: number;
}

export interface SendSummaryResult {
  status: string;
  recipient: string;
  date: string;
}

// ---------- Billing (mirrors backend/models/billing.py) ----------
export type PayMode = "upi" | "cash" | "bank" | "creditor";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  opening_balance: number;
  created_at: string;
}

export interface CustomerView extends Customer {
  billed: number;
  received: number;
  closing_balance: number;
  bills: number;
}

export interface CustomerCreate {
  name: string;
  phone: string;
  opening_balance: number;
}

export type CustomerUpdate = Partial<CustomerCreate>;

export interface MoneyAccount {
  id: string;
  name: string;
  created_at: string;
}

export interface MoneyAccountCreate {
  name: string;
}

export interface PaymentIn {
  amount: number;
  mode: PayMode;
  account_id: string;
  vendor_id: string;
  notes: string;
}

export interface Receipt {
  id: string;
  customer_id: string;
  customer_name: string;
  bill_id: string;
  bill_no: string;
  amount: number;
  mode: PayMode;
  account_id: string;
  account_name: string;
  vendor_payment_id: string;
  notes: string;
  voided: boolean;
  created_at: string;
}

export interface BillItemIn {
  unit_id: string;
  quantity: number;
  rate: number;
}

export interface BillItem {
  unit_id: string;
  lot_id: string;
  full_code: string;
  item_name: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface BillCreate {
  customer_id: string;
  items: BillItemIn[];
  payments: PaymentIn[];
  notes: string;
}

export interface ReceiveCreate {
  payments: PaymentIn[];
  notes: string;
  date: string;
}

export interface PaidPart {
  mode: PayMode;
  account_name: string;
  amount: number;
}

export interface Bill {
  id: string;
  bill_no: string;
  customer_id: string;
  customer_name: string;
  items: BillItem[];
  total_pieces: number;
  total: number;
  received: number;
  mode: PayMode;
  account_name: string;
  paid_by: PaidPart[];
  notes: string;
  cancelled: boolean;
  created_at: string;
}

export interface ShopSettings {
  name: string;
  address: string;
  phone: string;
  gstin: string;
}

export type ShopSettingsUpdate = ShopSettings;

export interface StatementEntry {
  date: string;
  kind: "bill" | "receipt";
  ref: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface Statement {
  customer: CustomerView;
  entries: StatementEntry[];
}

// ---------- Ledgers (mirrors backend/models/ledgers.py) ----------
export type LedgerKind = "debtor" | "creditor";
export type PartyType = "customer" | "vendor" | "worker" | "head";

export interface LedgerHead {
  id: string;
  name: string;
  kind: LedgerKind;
  phone: string;
  opening_balance: number;
  created_at: string;
}

export interface LedgerHeadCreate {
  name: string;
  kind: LedgerKind;
  phone: string;
  opening_balance: number;
}

export interface LedgerEntry {
  id: string;
  head_id: string;
  type: "charge" | "payment";
  amount: number;
  notes: string;
  voided: boolean;
  created_at: string;
}

export interface LedgerEntryCreate {
  type: "charge" | "payment";
  amount: number;
  notes: string;
  date: string;
}

export interface LedgerRow {
  party: PartyType;
  id: string;
  name: string;
  subtitle: string;
  balance: number;
}

export interface Ledgers {
  debtors: LedgerRow[];
  creditors: LedgerRow[];
  total_debtors: number;
  total_creditors: number;
}

export interface LedgerLine {
  date: string;
  ref: string;
  description: string;
  plus: number;
  minus: number;
  balance: number;
  entry_id: string;
}

export interface LedgerStatement {
  party: PartyType;
  id: string;
  kind: LedgerKind;
  name: string;
  subtitle: string;
  opening_balance: number;
  plus_label: string;
  minus_label: string;
  lines: LedgerLine[];
  total_plus: number;
  total_minus: number;
  closing_balance: number;
}

export interface Today {
  date: string;
}

export interface OverdueRow {
  customer_id: string;
  name: string;
  phone: string;
  balance: number;
  overdue_amount: number;
  oldest_unpaid: string;
  days: number;
}

export interface LowStockItem {
  item_name: string;
  shop: number;
  pressing: number;
  threshold: number;
  low: boolean;
}

export interface LowStock {
  default_threshold: number;
  items: LowStockItem[];
}

export interface LowStockUpdate {
  item_name: string;
  threshold: number;
}
