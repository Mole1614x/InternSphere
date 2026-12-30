"""Authoritative inclusive internship calendar in the configured organization zone."""
from calendar import monthrange
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from app.core.config import get_settings

MAX_CUSTOM_DAYS = 3660  # bounded schedules, up to roughly ten years


def organization_today() -> date:
    return datetime.now(ZoneInfo(get_settings().organization_timezone)).date()


def calculate_end_date(joining: date, unit: str, amount: int | None, custom_days: int | None = None) -> date:
    try:
        if unit == "custom":
            if custom_days is None or not 1 <= custom_days <= MAX_CUSTOM_DAYS:
                raise ValueError("Custom duration must be between 1 and 3660 days.")
            return joining + timedelta(days=custom_days - 1)
        if custom_days is not None:
            raise ValueError("Custom days are only allowed with the custom duration.")
        if amount is None or amount < 1:
            raise ValueError("Invalid duration.")
        if unit == "days":
            return joining + timedelta(days=amount - 1)
        if unit == "months":
            year, month_index = divmod(joining.year * 12 + joining.month - 1 + amount, 12)
            month = month_index + 1
            anniversary = date(year, month, min(joining.day, monthrange(year, month)[1]))
            return anniversary - timedelta(days=1)
        raise ValueError("Unknown duration.")
    except (OverflowError, ValueError) as exc:
        raise ValueError("Invalid internship dates or duration." if isinstance(exc, OverflowError) else str(exc)) from None


def timeline(joining: date, end: date, today: date) -> dict:
    total = (end - joining).days + 1
    if total < 1:
        raise ValueError("Internship end date precedes joining date.")
    elapsed = (today - joining).days
    completed = max(0, min(total, elapsed))
    current = max(0, min(total, elapsed + 1))
    return {
        "total_days": total, "current_day": current, "completed_days": completed,
        "remaining_days": total - completed, "progress_percentage": round(100 * completed / total, 2),
        "current_week": (current + 6) // 7, "total_weeks": (total + 6) // 7,
        "internship_status": "upcoming" if today < joining else "completed" if today > end else "ongoing",
    }


def milestones(joining: date, end: date) -> list[tuple[int, int, date]]:
    total = (end - joining).days + 1
    if total < 1:
        raise ValueError("Invalid internship date range.")
    return [(day // 15, day, joining + timedelta(days=day - 1)) for day in range(15, total + 1, 15)]
