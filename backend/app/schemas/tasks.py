"""Task API contracts. Never accept client timestamps, ownership or server status fields."""
from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.schemas.organization import PositiveId

Status = Literal["not_started", "in_progress", "pending", "blocked", "completed", "cancelled"]
Priority = Literal["low", "medium", "high", "urgent"]
Period = Literal["morning", "evening"]
Title = Annotated[str, Field(min_length=1, max_length=180)]
Description = Annotated[str, Field(min_length=1, max_length=10000)]
Remark = Annotated[str, Field(min_length=1, max_length=4000)]
Version = Annotated[int, Field(gt=0)]

class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

class TaskCreate(Input):
    title: Title
    description: Description
    intern_user_id: PositiveId
    department_id: PositiveId
    assigned_date: date
    scheduled_date: date
    due_date: date
    period: Period
    priority: Priority
    request_id: UUID

class TaskPatch(Input):
    version: Version
    title: Title | None = None
    description: Description | None = None
    intern_user_id: PositiveId | None = None
    department_id: PositiveId | None = None
    assigned_date: date | None = None
    scheduled_date: date | None = None
    due_date: date | None = None
    period: Period | None = None
    priority: Priority | None = None
    cancel_reason: Remark | None = None

    @model_validator(mode="after")
    def check_fields(self):
        fields = self.model_fields_set - {"version"}
        if not fields or any(getattr(self, f) is None for f in fields):
            raise ValueError("Supply at least one non-null change.")
        if "cancel_reason" in fields and len(fields) != 1:
            raise ValueError("Cancellation must be a separate operation.")
        if ("intern_user_id" in fields) != ("department_id" in fields):
            raise ValueError("Provide both intern and department for reassignment.")
        return self

class TaskStatusPatch(Input):
    version: Version
    status: Literal["not_started", "in_progress", "pending", "blocked", "completed"]
    remarks: Remark | None = None
    blocker_reason: Annotated[str, Field(min_length=5, max_length=4000)] | None = None

    @model_validator(mode="after")
    def reason(self):
        if (self.status == "blocked") != (self.blocker_reason is not None):
            raise ValueError("A blocker explanation is required only for a blocked task.")
        return self

class TaskPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: str
    intern_user_id: int
    intern_name: str
    department_id: int
    department_name: str
    assigned_by_id: int
    assigned_by_name: str
    assigned_date: date
    scheduled_date: date
    due_date: date
    period: Period
    priority: Priority
    status: Status
    remarks: str | None
    blocker_reason: str | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    version: int
    overdue: bool

class HistoryPublic(BaseModel):
    id: int
    task_id: int
    actor_id: int
    actor_name: str
    action: str
    previous_status: Status | None
    new_status: Status
    remarks: str | None
    blocker_reason: str | None
    changes: dict
    created_at: datetime

class TaskEvent(BaseModel):
    id: int
    task_id: int
    actor_id: int
    action: str
    new_status: Status
    created_at: datetime

class TaskSummary(BaseModel):
    total: int
    not_started: int
    in_progress: int
    blocked: int
    completed: int
    cancelled: int
    pending: int  # legacy open-task aggregate
    pending_status: int  # explicitly waiting for action or approval
    overdue: int
    due_soon: int
    completion_percentage: float

class TaskDashboard(BaseModel):
    organization_date: date
    summary: TaskSummary
    today_summary: TaskSummary
    today_tasks: list[TaskPublic]
    events: list[TaskEvent]
