"""Attendance, immutable work intervals, policy revisions and audit log."""
from datetime import date, datetime
from uuid import UUID
from sqlalchemy import (
    CheckConstraint, Date, DateTime, ForeignKey, ForeignKeyConstraint,
    Identity, Index, Integer, String, Text, UniqueConstraint, func, text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.identity import TimestampMixin


class WorkPolicy(Base):
    """Effective-dated policy; a new revision never edits an earlier record."""
    __tablename__ = "work_policies"
    __table_args__ = (
        Index('ix_work_policies_fk_actor_id', 'actor_id'),
        CheckConstraint("target_minutes BETWEEN 1 AND 1440", name="valid_target"),
        CheckConstraint("weekday_mask BETWEEN 1 AND 127", name="valid_weekdays"),
        Index("ix_work_policy_effective", "effective_date", "id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    effective_date: Mapped[date] = mapped_column(Date, nullable=False)
    target_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    weekday_mask: Mapped[int] = mapped_column(Integer, nullable=False)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Attendance(TimestampMixin, Base):
    __tablename__ = "attendance"
    __table_args__ = (
        Index('ix_attendance_fk_corrected_by_id', 'corrected_by_id'),
        Index('ix_attendance_fk_policy_id', 'policy_id'),
        UniqueConstraint("intern_user_id", "attendance_date", name="uq_attendance_intern_date"),
        UniqueConstraint("id", "intern_user_id", name="uq_attendance_id_intern"),
        CheckConstraint("status IN ('present','absent','on_leave','non_working')", name="valid_status"),
        CheckConstraint("target_seconds BETWEEN 0 AND 86400", name="valid_target"),
        CheckConstraint("(corrected_productive_seconds IS NULL AND corrected_break_seconds IS NULL) OR "
                        "(corrected_productive_seconds IS NOT NULL AND corrected_break_seconds IS NOT NULL AND corrected_productive_seconds >= 0 AND corrected_break_seconds >= 0 AND "
                        "corrected_productive_seconds + corrected_break_seconds <= 90000)", name="valid_correction"),
        CheckConstraint("version > 0", name="positive_version"),
        Index("ix_attendance_date_intern", "attendance_date", "intern_user_id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    intern_user_id: Mapped[int] = mapped_column(ForeignKey("intern_profiles.user_id", ondelete="RESTRICT"))
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    policy_id: Mapped[int] = mapped_column(ForeignKey("work_policies.id", ondelete="RESTRICT"))
    timezone: Mapped[str] = mapped_column(String(80), nullable=False)
    target_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    corrected_productive_seconds: Mapped[int | None] = mapped_column(Integer)
    corrected_break_seconds: Mapped[int | None] = mapped_column(Integer)
    correction_reason: Mapped[str | None] = mapped_column(Text)
    corrected_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    corrected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"), nullable=False)
    sessions: Mapped[list["WorkSession"]] = relationship(back_populates="attendance", order_by="WorkSession.check_in")


class WorkSession(TimestampMixin, Base):
    __tablename__ = "work_sessions"
    __table_args__ = (
        Index('ix_work_sessions_fk_attendance_id_intern_user_id', 'attendance_id', 'intern_user_id'),
        ForeignKeyConstraint(["attendance_id", "intern_user_id"], ["attendance.id", "attendance.intern_user_id"], ondelete="RESTRICT"),
        CheckConstraint("status IN ('active','on_break','checked_out')", name="valid_status"),
        CheckConstraint("(status = 'checked_out') = (check_out IS NOT NULL)", name="closed_consistency"),
        CheckConstraint("check_out IS NULL OR check_out >= check_in", name="valid_interval"),
        CheckConstraint("cutoff_at > check_in AND (check_out IS NULL OR check_out <= cutoff_at)", name="valid_cutoff"),
        CheckConstraint("version > 0", name="positive_version"),
        Index("uq_work_session_open_intern", "intern_user_id", unique=True, postgresql_where=text("check_out IS NULL")),
        Index("ix_work_sessions_intern_start", "intern_user_id", "check_in"),
        Index("ix_work_sessions_attendance", "attendance_id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    attendance_id: Mapped[int] = mapped_column(Integer, nullable=False)
    intern_user_id: Mapped[int] = mapped_column(Integer, nullable=False)
    check_in: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    check_out: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cutoff_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"), nullable=False)
    completion_reason: Mapped[str | None] = mapped_column(Text)
    attendance: Mapped[Attendance] = relationship(back_populates="sessions")
    breaks: Mapped[list["WorkBreak"]] = relationship(back_populates="session", order_by="WorkBreak.started_at")


class WorkBreak(Base):
    __tablename__ = "work_breaks"
    __table_args__ = (
        CheckConstraint("ended_at IS NULL OR ended_at >= started_at", name="valid_interval"),
        Index("uq_work_break_open_session", "session_id", unique=True, postgresql_where=text("ended_at IS NULL")),
        Index("ix_work_break_session_start", "session_id", "started_at"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("work_sessions.id", ondelete="RESTRICT"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    break_type: Mapped[str] = mapped_column(String(20), server_default=text("'break'"), nullable=False)
    session: Mapped[WorkSession] = relationship(back_populates="breaks")


class WorkHistory(Base):
    __tablename__ = "work_status_history"
    __table_args__ = (
        Index('ix_work_status_history_fk_session_id', 'session_id'),
        UniqueConstraint("actor_id", "request_id", name="uq_work_history_request"),
        Index("ix_work_history_intern_id", "intern_user_id", "id"),
        Index("ix_work_history_attendance_id", "attendance_id", "id"),
        CheckConstraint("action IN ('check_in','take_break','resume','check_out','force_close','attendance_correct','hours_correct')", name="valid_action"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    intern_user_id: Mapped[int] = mapped_column(ForeignKey("intern_profiles.user_id", ondelete="RESTRICT"))
    attendance_id: Mapped[int] = mapped_column(ForeignKey("attendance.id", ondelete="RESTRICT"))
    session_id: Mapped[int | None] = mapped_column(ForeignKey("work_sessions.id", ondelete="RESTRICT"))
    action: Mapped[str] = mapped_column(String(24), nullable=False)
    previous_state: Mapped[str | None] = mapped_column(String(20))
    new_state: Mapped[str] = mapped_column(String(20), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    changes: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"), nullable=False)
    request_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
