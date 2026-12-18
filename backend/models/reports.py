from typing import Optional

from pydantic import BaseModel, Field


class SummarySettings(BaseModel):
    enabled: bool
    recipient: str
    send_time: str
    timezone: str
    last_sent_date: Optional[str] = None
    overdue_days: int = 7


class SummarySettingsUpdate(BaseModel):
    enabled: Optional[bool] = None
    overdue_days: Optional[int] = Field(default=None, ge=1, le=365)


class SendSummaryResult(BaseModel):
    status: str
    recipient: str
    date: str
