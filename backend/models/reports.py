from typing import Optional

from pydantic import BaseModel


class SummarySettings(BaseModel):
    enabled: bool
    recipient: str
    send_time: str
    timezone: str
    last_sent_date: Optional[str] = None


class SummarySettingsUpdate(BaseModel):
    enabled: bool


class SendSummaryResult(BaseModel):
    status: str
    recipient: str
    date: str
