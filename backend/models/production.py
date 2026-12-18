import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field

Department = Literal["cutting", "fabrication", "cast", "pressing", "shop"]
DEPARTMENTS: list[str] = ["cutting", "fabrication", "cast", "pressing", "shop"]
WorkerRole = Literal["cutting", "fabrication", "cast"]
ROLE_PREFIX = {"cutting": "CT", "fabrication": "F", "cast": "CA"}
MovementType = Literal["purchase", "cut", "pieces", "move", "sale", "undo"]
LotStatus = Literal["cutting", "cut"]


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


# ---------- Team ----------

class Worker(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    code: str
    role: WorkerRole
    active: bool = True
    rate: float = 0
    current_pieces: int = 0
    created_at: datetime = Field(default_factory=now_utc)


class WorkerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    role: WorkerRole
    code: str = Field(default="", max_length=20)
    rate: float = Field(default=0, ge=0)


class WorkerUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=60)
    code: Optional[str] = Field(default=None, min_length=1, max_length=20)
    active: Optional[bool] = None
    rate: Optional[float] = Field(default=None, ge=0)


class NextCode(BaseModel):
    code: str


# ---------- Fabric batches (factory inventory) ----------

class Fabric(BaseModel):
    id: str = Field(default_factory=new_id)
    batch_no: str
    name: str
    total_meters: float = 0
    available_meters: float = 0
    supplier: str = ""
    vendor_id: str = ""
    rate_per_meter: Optional[float] = None
    created_at: datetime = Field(default_factory=now_utc)


class FabricPurchaseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    meters: float = Field(gt=0)
    batch_no: str = Field(default="", max_length=30)
    vendor_id: str = ""
    rate_per_meter: Optional[float] = Field(default=None, ge=0)
    notes: str = ""


class Vendor(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    batches: int = 0
    meters: float = 0
    created_at: datetime = Field(default_factory=now_utc)


class VendorCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class FabricBulkCreate(BaseModel):
    rows: list[FabricPurchaseCreate] = Field(min_length=1, max_length=200)


class VendorReportRow(BaseModel):
    vendor_id: str
    name: str
    month_batches: int
    month_meters: float
    month_value: float
    month_unpriced: int
    month_priced_meters: float = 0
    total_value: float
    paid: float
    balance: float


class VendorPayment(BaseModel):
    id: str = Field(default_factory=new_id)
    vendor_id: str
    vendor_name: str
    amount: float
    notes: str = ""
    voided: bool = False
    created_at: datetime = Field(default_factory=now_utc)


class VendorPaymentCreate(BaseModel):
    vendor_id: str
    amount: float = Field(gt=0)
    notes: str = Field(default="", max_length=200)
    date: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")


# ---------- Lots (cutting jobs) & stock units ----------

class SizeCount(BaseModel):
    size: str = Field(min_length=1, max_length=20)
    count: int = Field(ge=0)


class StockUnit(BaseModel):
    """Pieces of one lot sitting in one department under one full batch code."""
    id: str = Field(default_factory=new_id)
    lot_id: str
    item_name: str
    batch_no: str
    cut_no: str
    fab_code: str = ""
    fab_name: str = ""
    fab_worker_id: str = ""
    cast_code: str = ""
    cast_name: str = ""
    cast_worker_id: str = ""
    full_code: str
    department: Department
    quantity: int
    updated_at: datetime = Field(default_factory=now_utc)


class Lot(BaseModel):
    id: str = Field(default_factory=new_id)
    cut_no: str
    batch_id: str
    batch_no: str
    fabric_name: str
    item_name: str
    cutter_id: str = ""
    cutter_name: str = ""
    meters_used: float
    status: LotStatus = "cutting"
    total_pieces: int = 0
    sold: int = 0
    sizes: list[SizeCount] = []
    created_at: datetime = Field(default_factory=now_utc)
    completed_at: Optional[datetime] = None


class LotView(Lot):
    stock: dict[str, int]
    units: list[StockUnit]


class CutLotCreate(BaseModel):
    batch_id: str
    cutter_id: str
    meters_used: float = Field(gt=0)
    item_name: str = ""
    notes: str = ""


class PiecesCreate(BaseModel):
    sizes: list[SizeCount] = Field(min_length=1)


class MoveCreate(BaseModel):
    quantity: int = Field(gt=0)
    worker_id: str = ""
    notes: str = ""


class Movement(BaseModel):
    id: str = Field(default_factory=new_id)
    type: MovementType
    lot_id: Optional[str] = None
    cut_no: Optional[str] = None
    batch_no: Optional[str] = None
    item_name: str
    from_department: Optional[str] = None
    to_department: Optional[str] = None
    from_code: Optional[str] = None
    to_code: Optional[str] = None
    worker_name: str = ""
    worker_id: str = ""
    pay_worker_id: str = ""
    pay_rate: Optional[float] = None
    quantity: float
    unit: Literal["pcs", "m"]
    available_before: Optional[float] = None
    left_at_from: Optional[float] = None
    notes: str = ""
    undone: bool = False
    undo_of: Optional[str] = None
    bill_id: str = ""
    created_at: datetime = Field(default_factory=now_utc)


class MoveResult(BaseModel):
    unit: StockUnit
    movement_id: str


class Payment(BaseModel):
    id: str = Field(default_factory=new_id)
    worker_id: str
    worker_name: str
    worker_code: str
    amount: float
    notes: str = ""
    voided: bool = False
    created_at: datetime = Field(default_factory=now_utc)


class PaymentCreate(BaseModel):
    worker_id: str
    amount: float = Field(gt=0)
    notes: str = Field(default="", max_length=200)
    date: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")


class PaymentSummaryRow(BaseModel):
    worker_id: str
    name: str
    code: str
    role: str
    active: bool
    rate: float
    returned: int
    earned: float
    paid: float
    balance: float


class SellCreate(BaseModel):
    quantity: int = Field(gt=0)
    notes: str = ""


class Tag(BaseModel):
    full_code: str
    item_name: str
    department: str
    quantity: int
    batch_no: str
    cut_no: str
    fabric_name: str = ""
    cutter_name: str = ""
    fab_code: str = ""
    fab_name: str = ""
    cast_code: str = ""
    cast_name: str = ""
    sizes: list[SizeCount] = []
    notes: str = ""
    date: datetime


class WorkerReportRow(BaseModel):
    worker_id: str
    name: str
    code: str
    active: bool
    given: int
    returned: int
    pending: int
    return_pct: float
    last_given: Optional[datetime] = None
    pending_since: Optional[datetime] = None
    pending_codes: list[str] = []
    overdue_pieces: int = 0
    overdue_codes: list[str] = []
    overdue_days: int = 7


# ---------- Dashboard ----------

class ItemStockRow(BaseModel):
    item_name: str
    stock: dict[str, int]
    total: int


class DepartmentItem(BaseModel):
    item_name: str
    pieces: int


class DepartmentSummary(BaseModel):
    department: str
    total: int
    items: list[DepartmentItem]


class Dashboard(BaseModel):
    fabric_meters: float
    fabrics: list[Fabric]
    in_process_pieces: int
    shop_pieces: int
    lot_count: int
    cutting_in_progress: int
    sold_pieces: int
    departments: list[DepartmentSummary]
    rows: list[ItemStockRow]
    recent: list[Movement]
