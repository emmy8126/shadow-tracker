// Mirrors backend/models/production.py — keep in sync by hand.
export type Department = "cutting" | "fabrication" | "cast" | "pressing" | "shop";

export interface Fabric {
  id: string;
  name: string;
  total_meters: number;
  available_meters: number;
  created_at: string;
}

export interface FabricPurchaseCreate {
  name: string;
  meters: number;
  supplier: string;
  notes: string;
}

export interface SizeCount {
  size: string;
  count: number;
}

export interface Lot {
  id: string;
  lot_number: string;
  item_name: string;
  fabric_id: string;
  fabric_name: string;
  meters_used: number;
  total_pieces: number;
  sizes: SizeCount[];
  stock: Record<Department, number>;
  created_at: string;
}

export interface CutLotCreate {
  fabric_id: string;
  item_name: string;
  meters_used: number;
  sizes: SizeCount[];
  notes: string;
}

export interface MoveCreate {
  from_department: Department;
  quantity: number;
  notes: string;
}

export interface Movement {
  id: string;
  type: "purchase" | "cut" | "move";
  lot_id: string | null;
  lot_number: string | null;
  item_name: string;
  from_department: string | null;
  to_department: string | null;
  quantity: number;
  unit: "pcs" | "m";
  available_before: number | null;
  left_at_from: number | null;
  notes: string;
  created_at: string;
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
}

export interface SummarySettingsUpdate {
  enabled: boolean;
}

export interface SendSummaryResult {
  status: string;
  recipient: string;
  date: string;
}
