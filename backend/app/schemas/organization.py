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
