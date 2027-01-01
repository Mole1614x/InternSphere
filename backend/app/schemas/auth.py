"""Explicit authentication request and response contracts (never expose hashes)."""
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator

Password = Annotated[SecretStr, Field(min_length=1, max_length=128)]
NewPassword = Annotated[SecretStr, Field(min_length=12, max_length=128)]


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: Password

    @field_validator("email", mode="before")
    @classmethod
    def trim_email(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: Password
    new_password: NewPassword


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    new_password: NewPassword


class AdminCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    full_name: Annotated[str, Field(min_length=1, max_length=150)]
    password: NewPassword

    @field_validator("full_name", "email", mode="before")
    @classmethod
    def trim_identity(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class DepartmentPublic(BaseModel):
    id: int
    code: str
    name: str


class AssessmentPublic(BaseModel):
    id: int
    sequence: int
    milestone_day: int
    scheduled_date: date
    status: Literal["upcoming", "due", "overdue", "in_progress", "submitted", "evaluation_pending", "completed", "bypassed"]
    days_until: int
    created_at: datetime
    updated_at: datetime
    original_scheduled_date: date | None = None
    rescheduled: bool = False
    version: int = 1
    attempt: dict | None = None
    provider_mode: str = "unavailable"
    provider_available: bool = False
    can_launch: bool = False
    can_sync: bool = False
    can_exception: bool = False


class ProfilePublic(BaseModel):
    id: int
    department: DepartmentPublic
    duration: str
    joining_date: date
    end_date: date
    total_days: int
    current_day: int
    completed_days: int
    remaining_days: int
    as_of_date: date
    duration_id: int
    custom_duration_days: int | None
    progress_percentage: float
    current_week: int
    total_weeks: int
    internship_status: Literal["upcoming", "ongoing", "completed"]
    next_assessment: AssessmentPublic | None = None
    overdue_assessment_count: int = 0
    organization_timezone: str = "Asia/Kolkata"


class UserPublic(BaseModel):
    id: int
    email: str
    full_name: str
    role: Literal["admin", "intern"]
    is_active: bool
    must_change_password: bool
    intern_profile: ProfilePublic | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserPublic


class BrowserSessionResponse(BaseModel):
    expires_in: int
    user: UserPublic


class DepartmentAccountSummary(DepartmentPublic):
    is_active: bool
    total_interns: int = Field(ge=0)
    active_interns: int = Field(ge=0)


class AdminSummary(BaseModel):
    total_interns: int = Field(ge=0)
    active_interns: int = Field(ge=0)
    inactive_interns: int = Field(ge=0)
    departments: list[DepartmentAccountSummary]
    as_of: datetime
    organization_date: date | None = None
    organization_timezone: str = "Asia/Kolkata"
    upcoming_internships: int = 0
    ongoing_internships: int = 0
    completed_internships: int = 0
    upcoming_assessments: int = 0
    due_assessments: int = 0
    overdue_assessments: int = 0
