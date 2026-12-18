"""Server-side date helpers. The pod clock is UTC — anchor "today" here, never in the browser."""

import os
from datetime import datetime
from zoneinfo import ZoneInfo


def today_iso(tz: str | None = None) -> str:
    """Today's date as YYYY-MM-DD in `tz` (default: APP_TZ env, else UTC)."""
    zone = tz or os.environ.get("APP_TZ", "UTC")
    return datetime.now(ZoneInfo(zone)).strftime("%Y-%m-%d")


def paid_on(day: str | None, tz: str | None = None) -> datetime:
    """UTC timestamp for a payment received on local date `day` (YYYY-MM-DD); empty or today = now.
    Raises ValueError for a bad or future date."""
    from datetime import timezone
    zone = ZoneInfo(tz or os.environ.get("APP_TZ", "UTC"))
    now = datetime.now(timezone.utc)
    if not day or day == today_iso(str(zone)):
        return now
    d = datetime.strptime(day, "%Y-%m-%d").replace(hour=12, tzinfo=zone)
    if day > today_iso(str(zone)):
        raise ValueError("Payment date cannot be in the future")
    return d.astimezone(timezone.utc)
