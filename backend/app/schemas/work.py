"""Strict work-session command schemas. Clocks and ownership are server managed."""
from datetime import date
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

WorkState = Literal["not_checked_in", "active", "on_break", "checked_out"]
AttendanceState = Literal["present", "absent", "on_leave", "non_working", "unmarked", "future"]


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    request_id: UUID


class Transition(Command):
    session_id: int = Field(gt=0)
    version: int = Field(gt=0)


class ForceClose(Transition):
    reason: str = Field(min_length=5, max_length=1000)


class AdminStatusChange(Command):
    status: Literal["active", "launched", "sign_out"]
    session_id: int | None = Field(default=None, gt=0)
    version: int | None = Field(default=None, gt=0)
    reason: str = Field(min_length=5, max_length=1000)
    confirm: Literal[True]

    @model_validator(mode="after")
    def matching_session(self):
        if (self.session_id is None) != (self.version is None):
            raise ValueError("Session ID and version must be supplied together.")
        if self.status != "active" and self.session_id is None:
            raise ValueError("Select an open session.")
        return self


class AttendanceCorrection(Command):
    intern_user_id: int = Field(gt=0)
    attendance_date: date
    version: int = Field(ge=0)
    status: Literal["present", "absent", "on_leave", "non_working"]
    reason: str = Field(min_length=5, max_length=1000)


class HoursCorrection(Command):
    intern_user_id: int = Field(gt=0)
    attendance_date: date
    version: int = Field(gt=0)
    productive_seconds: int = Field(ge=0, le=90000)
    break_seconds: int = Field(ge=0, le=90000)
    reason: str = Field(min_length=5, max_length=1000)


class PolicyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    target_minutes: int = Field(ge=1, le=1440)
    working_days: list[int] = Field(min_length=1, max_length=7)
    reason: str = Field(min_length=5, max_length=1000)

    @field_validator("working_days")
    @classmethod
    def valid_weekdays(cls, days):
        if len(set(days)) != len(days) or any(day not in range(7) for day in days):
            raise ValueError("Select unique weekdays (Monday=0, Sunday=6).")
        return sorted(days)
