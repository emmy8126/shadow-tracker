import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field

Department = Literal["cutting", "fabrication", "cast", "pressing", "shop"]
DEPARTMENTS: list[str] = ["cutting", "fabrication", "cast", "pressing", "shop"]
MovementType = Literal["purchase", "cut", "move"]


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


class Fabric(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    total_meters: float = 0
    available_meters: float = 0
    created_at: datetime = Field(default_factory=now_utc)


class FabricPurchaseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    meters: float = Field(gt=0)
    supplier: str = ""
    notes: str = ""


class SizeCount(BaseModel):
    size: str = Field(min_length=1, max_length=20)
    count: int = Field(ge=0)


class Lot(BaseModel):
    id: str = Field(default_factory=new_id)
    lot_number: str
    item_name: str
    fabric_id: str
    fabric_name: str
    meters_used: float
    total_pieces: int
    sizes: list[SizeCount]
    stock: dict[str, int]
    created_at: datetime = Field(default_factory=now_utc)


class CutLotCreate(BaseModel):
    fabric_id: str
    item_name: str = ""
    meters_used: float = Field(gt=0)
    sizes: list[SizeCount] = Field(min_length=1)
    notes: str = ""


class MoveCreate(BaseModel):
    from_department: Department
    quantity: int = Field(gt=0)
    notes: str = ""


class Movement(BaseModel):
    id: str = Field(default_factory=new_id)
    type: MovementType
    lot_id: Optional[str] = None
    lot_number: Optional[str] = None
    item_name: str
    from_department: Optional[str] = None
    to_department: Optional[str] = None
    quantity: float
    unit: Literal["pcs", "m"]
    available_before: Optional[float] = None
    left_at_from: Optional[float] = None
    notes: str = ""
    created_at: datetime = Field(default_factory=now_utc)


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
    departments: list[DepartmentSummary]
    rows: list[ItemStockRow]
    recent: list[Movement]
