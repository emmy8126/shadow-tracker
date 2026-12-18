from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from models.production import new_id, now_utc

PayMode = Literal["upi", "cash", "bank", "creditor"]


class Customer(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    phone: str = ""
    opening_balance: float = 0
    created_at: datetime = Field(default_factory=now_utc)


class CustomerView(Customer):
    billed: float = 0
    received: float = 0
    closing_balance: float = 0
    bills: int = 0


class CustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str = Field(default="", max_length=20)
    opening_balance: float = 0


class CustomerUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    phone: Optional[str] = Field(default=None, max_length=20)
    opening_balance: Optional[float] = None


class MoneyAccount(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    created_at: datetime = Field(default_factory=now_utc)


class MoneyAccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)


class PaymentIn(BaseModel):
    """How money came in. upi/bank need account_id, creditor needs vendor_id, cash needs neither."""
    amount: float = Field(ge=0)
    mode: PayMode = "cash"
    account_id: str = ""
    vendor_id: str = ""
    notes: str = Field(default="", max_length=200)


class ReceiveCreate(BaseModel):
    """Money received later, possibly split across UPI / cash / bank / creditor."""
    payments: list[PaymentIn] = Field(min_length=1, max_length=8)
    notes: str = Field(default="", max_length=200)
    date: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")


class PaidPart(BaseModel):
    mode: PayMode
    account_name: str = ""
    amount: float


class Receipt(BaseModel):
    id: str = Field(default_factory=new_id)
    customer_id: str
    customer_name: str
    bill_id: str = ""
    bill_no: str = ""
    amount: float
    mode: PayMode
    account_id: str = ""
    account_name: str = ""
    vendor_payment_id: str = ""
    notes: str = ""
    voided: bool = False
    created_at: datetime = Field(default_factory=now_utc)


class BillItemIn(BaseModel):
    unit_id: str
    quantity: int = Field(gt=0)
    rate: float = Field(ge=0)


class BillItem(BaseModel):
    unit_id: str
    lot_id: str
    full_code: str
    item_name: str
    quantity: int
    rate: float
    amount: float


class BillCreate(BaseModel):
    customer_id: str
    items: list[BillItemIn] = Field(min_length=1, max_length=100)
    payments: list[PaymentIn] = Field(default=[], max_length=8)
    notes: str = Field(default="", max_length=200)


class Bill(BaseModel):
    id: str = Field(default_factory=new_id)
    bill_no: str
    customer_id: str
    customer_name: str
    items: list[BillItem]
    total_pieces: int
    total: float
    received: float = 0
    mode: PayMode = "cash"
    account_name: str = ""
    paid_by: list[PaidPart] = []
    notes: str = ""
    cancelled: bool = False
    created_at: datetime = Field(default_factory=now_utc)


DEFAULT_SHOP_NAME = "Copper X Clothing System"


class ShopSettings(BaseModel):
    name: str = DEFAULT_SHOP_NAME
    address: str = ""
    phone: str = ""
    gstin: str = ""


class ShopSettingsUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    address: str = Field(default="", max_length=200)
    phone: str = Field(default="", max_length=40)
    gstin: str = Field(default="", max_length=20)


class StatementEntry(BaseModel):
    date: datetime
    kind: Literal["bill", "receipt"]
    ref: str
    description: str
    debit: float = 0
    credit: float = 0
    balance: float


class Statement(BaseModel):
    customer: CustomerView
    entries: list[StatementEntry]


class Today(BaseModel):
    date: str


class OverdueRow(BaseModel):
    customer_id: str
    name: str
    phone: str = ""
    balance: float
    overdue_amount: float
    oldest_unpaid: datetime
    days: int


class LowStockItem(BaseModel):
    item_name: str
    shop: int
    pressing: int
    threshold: int
    low: bool


class LowStock(BaseModel):
    default_threshold: int
    items: list[LowStockItem]


class LowStockUpdate(BaseModel):
    """item_name empty = change the default for all items."""
    item_name: str = ""
    threshold: int = Field(ge=0, le=1000000)
