from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from models.production import new_id, now_utc

LedgerKind = Literal["debtor", "creditor"]
PartyType = Literal["customer", "vendor", "worker", "head"]


class LedgerHead(BaseModel):
    """A person/account you add by hand: a debtor (owes you) or a creditor (you owe them)."""
    id: str = Field(default_factory=new_id)
    name: str
    kind: LedgerKind
    phone: str = ""
    opening_balance: float = 0
    created_at: datetime = Field(default_factory=now_utc)


class LedgerHeadCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    kind: LedgerKind
    phone: str = Field(default="", max_length=20)
    opening_balance: float = 0


class LedgerEntry(BaseModel):
    """charge = balance goes up (they owe more / you owe more); payment = balance goes down."""
    id: str = Field(default_factory=new_id)
    head_id: str
    type: Literal["charge", "payment"]
    amount: float
    notes: str = ""
    voided: bool = False
    created_at: datetime = Field(default_factory=now_utc)


class LedgerEntryCreate(BaseModel):
    type: Literal["charge", "payment"]
    amount: float = Field(gt=0)
    notes: str = Field(default="", max_length=200)
    date: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")


class LedgerRow(BaseModel):
    party: PartyType
    id: str
    name: str
    subtitle: str = ""
    balance: float


class Ledgers(BaseModel):
    debtors: list[LedgerRow]
    creditors: list[LedgerRow]
    total_debtors: float
    total_creditors: float


class LedgerLine(BaseModel):
    date: datetime
    ref: str = ""
    description: str
    plus: float = 0
    minus: float = 0
    balance: float
    entry_id: str = ""


class LedgerStatement(BaseModel):
    party: PartyType
    id: str
    kind: LedgerKind
    name: str
    subtitle: str = ""
    opening_balance: float
    plus_label: str
    minus_label: str
    lines: list[LedgerLine]
    total_plus: float
    total_minus: float
    closing_balance: float
