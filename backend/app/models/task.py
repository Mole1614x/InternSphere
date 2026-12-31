"""One independent daily assignment per intern, with immutable activity history."""
from datetime import date, datetime
from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Identity, Index, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from uuid import UUID as PythonUUID
from app.db.base import Base
from app.models.identity import TimestampMixin, User, Department, InternProfile

STATUSES = ("not_started", "in_progress", "pending", "blocked", "completed", "cancelled")
PRIORITIES = ("low", "medium", "high", "urgent")
PERIODS = ("morning", "evening")
ACTIONS = ("created", "edited", "reassigned", "status_changed", "remarked", "cancelled")
STATUS_SQL = "'not_started','in_progress','pending','blocked','completed','cancelled'"

class TaskAssignment(TimestampMixin, Base):
    __tablename__ = "task_assignments"
    __table_args__ = (
        CheckConstraint("length(btrim(title)) > 0 AND length(btrim(description)) > 0", name="nonempty_content"),
        CheckConstraint(f"status IN ({STATUS_SQL})", name="valid_status"),
        CheckConstraint("priority IN ('low','medium','high','urgent')", name="valid_priority"),
        CheckConstraint("period IN ('morning','evening')", name="valid_period"),
        CheckConstraint("assigned_date <= scheduled_date AND scheduled_date <= due_date", name="valid_dates"),
        CheckConstraint("(status = 'completed') = (completed_at IS NOT NULL)", name="completion_consistency"),
        CheckConstraint("(status = 'blocked' AND blocker_reason IS NOT NULL AND length(btrim(blocker_reason)) >= 5) OR (status <> 'blocked' AND blocker_reason IS NULL)", name="blocker_consistency"),
        CheckConstraint("version > 0", name="positive_version"),
        UniqueConstraint("assigned_by_id", "request_id", name="uq_task_assignments_request"),
        Index("ix_tasks_intern_schedule", "intern_user_id", "scheduled_date", "id"),
        Index("ix_tasks_department_status", "department_id", "status"),
        Index("ix_tasks_status_due", "status", "due_date"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    intern_user_id: Mapped[int] = mapped_column(ForeignKey("intern_profiles.user_id", ondelete="RESTRICT"), nullable=False)
    assigned_by_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"), nullable=False)
    assigned_date: Mapped[date] = mapped_column(Date, nullable=False)
    scheduled_date: Mapped[date] = mapped_column(Date, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    period: Mapped[str] = mapped_column(String(10), nullable=False)
    priority: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(20), server_default=text("'not_started'"), nullable=False)
    remarks: Mapped[str | None] = mapped_column(Text)
    blocker_reason: Mapped[str | None] = mapped_column(Text)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"), nullable=False)
    request_id: Mapped[PythonUUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    department: Mapped[Department] = relationship()
    assigned_by: Mapped[User] = relationship(foreign_keys=[assigned_by_id])
    # The FK references the unique profile user_id, not another identity table.
    intern_profile: Mapped[InternProfile] = relationship()
    history: Mapped[list["TaskHistory"]] = relationship(back_populates="task", passive_deletes="all", order_by="TaskHistory.id")


class TaskHistory(Base):
    __tablename__ = "task_history"
    __table_args__ = (
        Index('ix_task_history_fk_actor_id', 'actor_id'),
        CheckConstraint(f"previous_status IS NULL OR previous_status IN ({STATUS_SQL})", name="valid_previous_status"),
        CheckConstraint(f"new_status IN ({STATUS_SQL})", name="valid_new_status"),
        CheckConstraint("action IN ('created','edited','reassigned','status_changed','remarked','cancelled')", name="valid_action"),
        Index("ix_task_history_task_id", "task_id", "id"),
        Index("ix_task_history_intern_id", "intern_user_id", "id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("task_assignments.id", ondelete="RESTRICT"), nullable=False)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    intern_user_id: Mapped[int] = mapped_column(ForeignKey("intern_profiles.user_id", ondelete="RESTRICT"), nullable=False)
    action: Mapped[str] = mapped_column(String(20), nullable=False)
    previous_status: Mapped[str | None] = mapped_column(String(20))
    new_status: Mapped[str] = mapped_column(String(20), nullable=False)
    remarks: Mapped[str | None] = mapped_column(Text)
    blocker_reason: Mapped[str | None] = mapped_column(Text)
    changes: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    task: Mapped[TaskAssignment] = relationship(back_populates="history")
    actor: Mapped[User] = relationship()
