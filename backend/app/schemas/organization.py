"""Validated organization inputs and safe, paginated response contracts."""
from datetime import datetime
from typing import Annotated, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.auth import DepartmentAccountSummary

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class DepartmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, Field(min_length=1, max_length=120)]
    code: Annotated[str, Field(min_length=1, max_length=40, pattern=r"^[a-z][a-z0-9_]*$")]
    description: Annotated[str, Field(max_length=2000)] | None = None
    is_active: bool = True

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value):
        return " ".join(value.split()) if isinstance(value, str) else value

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class DepartmentPatch(DepartmentInput):
    name: Annotated[str, Field(min_length=1, max_length=120)] | None = None
    code: Annotated[str, Field(min_length=1, max_length=40, pattern=r"^[a-z][a-z0-9_]*$")] | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def no_null_required(self):
        for field in ("name", "code", "is_active"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class DepartmentDetail(DepartmentAccountSummary):
    description: str | None
    created_at: datetime
    updated_at: datetime

from datetime import date
from typing import Literal
from pydantic import EmailStr
from app.schemas.auth import NewPassword, UserPublic

PositiveId = Annotated[int, Field(gt=0, le=2147483647)]
CustomDays = Annotated[int, Field(ge=1, le=3660)]


class InternInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: Annotated[str, Field(min_length=1, max_length=150)]
    email: EmailStr
    department_id: PositiveId
    duration_id: PositiveId
    joining_date: date
    custom_duration_days: CustomDays | None = None
    is_active: bool = True
    @field_validator("full_name", "email", mode="before")
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


class InternRegistration(InternInput):
    password: NewPassword


class InternPatch(InternInput):
    full_name: Annotated[str, Field(min_length=1, max_length=150)] | None = None
    email: EmailStr | None = None
    department_id: PositiveId | None = None
    duration_id: PositiveId | None = None
    joining_date: date | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def no_null_required(self):
        for field in ("full_name", "email", "department_id", "duration_id", "joining_date", "is_active"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class DurationPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    code: str
    label: str
    unit: Literal["days", "months", "custom"]
    amount: int | None


class DatePreview(BaseModel):
    duration_id: PositiveId
    joining_date: date
    custom_duration_days: CustomDays | None = None

from app.schemas.auth import AssessmentPublic


class AdminAssessmentPublic(AssessmentPublic):
    intern_user_id: int
    intern_name: str
    department_id: int
    department_name: str
