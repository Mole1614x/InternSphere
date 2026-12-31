"""Assessment milestones, attempts, authoritative results and append-only history."""
from datetime import date, datetime
from decimal import Decimal
from sqlalchemy import (CheckConstraint, Date, DateTime, ForeignKey, ForeignKeyConstraint,
    Identity, Integer, String, Text, Numeric, UniqueConstraint, Index, text, func)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.identity import InternProfile, TimestampMixin


class AssessmentSchedule(TimestampMixin, Base):
    __tablename__ = "assessment_schedules"
    __table_args__ = (
        UniqueConstraint("intern_profile_id", "sequence", name="uq_assessment_schedules_profile_sequence"),
        UniqueConstraint("id", "intern_profile_id", name="uq_assessment_schedule_owner"),
        CheckConstraint("sequence > 0 AND milestone_day = sequence * 15", name="valid_milestone"),
        CheckConstraint("status IN ('scheduled','in_progress','submitted','evaluation_pending','completed','bypassed','cancelled')", name="valid_status"),
        CheckConstraint("version > 0", name="positive_version"),
        Index("ix_assessment_schedules_status_date", "status", "scheduled_date"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    intern_profile_id: Mapped[int] = mapped_column(ForeignKey("intern_profiles.id", ondelete="RESTRICT"), nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    milestone_day: Mapped[int] = mapped_column(Integer, nullable=False)
    scheduled_date: Mapped[date] = mapped_column(Date, nullable=False)
    original_scheduled_date: Mapped[date] = mapped_column(Date, nullable=False, default=lambda ctx: ctx.get_current_parameters()["scheduled_date"])
    status: Mapped[str] = mapped_column(String(20), server_default=text("'scheduled'"), nullable=False)
    external_reference: Mapped[str | None] = mapped_column(String(200))
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"), nullable=False)
    profile: Mapped[InternProfile] = relationship(back_populates="assessments")
    attempts: Mapped[list["AssessmentAttempt"]] = relationship(back_populates="schedule", order_by="AssessmentAttempt.number")
    history: Mapped[list["AssessmentHistory"]] = relationship(back_populates="schedule", order_by="AssessmentHistory.id")


class AssessmentAttempt(TimestampMixin, Base):
    __tablename__ = "assessment_attempts"
    __table_args__ = (
        Index('ix_assessment_attempts_fk_schedule_id_intern_profile_id', 'schedule_id', 'intern_profile_id'),
        ForeignKeyConstraint(["schedule_id", "intern_profile_id"], ["assessment_schedules.id", "assessment_schedules.intern_profile_id"], ondelete="RESTRICT"),
        UniqueConstraint("schedule_id", "number", name="uq_assessment_attempt_number"),
        UniqueConstraint("provider_mode", "external_attempt_reference", name="uq_assessment_attempt_external"),
        CheckConstraint("number > 0 AND version > 0", name="positive_versions"),
        CheckConstraint("status IN ('in_progress','submitted','evaluation_pending','completed')", name="valid_status"),
        CheckConstraint("provider_mode IN ('demo','real')", name="valid_provider"),
        CheckConstraint("sync_status IN ('ready','failed')", name="valid_sync"),
        CheckConstraint("(submitted_at IS NULL) = (status = 'in_progress') AND (completed_at IS NOT NULL) = (status = 'completed')", name="valid_lifecycle"),
        CheckConstraint("(demo_score IS NULL OR (provider_mode = 'demo' AND demo_score BETWEEN 0 AND COALESCE(jsonb_array_length(demo_questions),3)))", name="valid_demo_score"),
        Index("uq_assessment_attempt_active", "schedule_id", unique=True, postgresql_where=text("status <> 'completed'")),
        Index("ix_assessment_attempts_profile", "intern_profile_id"),
        Index("ix_assessment_attempts_demo_expiry", "demo_deadline_at", postgresql_where=text("status = 'in_progress' AND provider_mode = 'demo' AND demo_deadline_at IS NOT NULL")),
        Index("ix_assessment_attempts_demo_template", "demo_template_id"),
        CheckConstraint("demo_questions IS NULL OR (provider_mode = 'demo' AND demo_deadline_at IS NOT NULL AND demo_deadline_at > launched_at AND demo_template_id IS NOT NULL AND demo_template_version > 0 AND demo_answers IS NOT NULL AND jsonb_array_length(demo_questions) BETWEEN 1 AND 60 AND jsonb_array_length(demo_answers) = jsonb_array_length(demo_questions))", name="valid_demo_snapshot"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    schedule_id: Mapped[int] = mapped_column(Integer, nullable=False)
    intern_profile_id: Mapped[int] = mapped_column(Integer, nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    launched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    external_assessment_reference: Mapped[str] = mapped_column(String(200), nullable=False)
    external_attempt_reference: Mapped[str] = mapped_column(String(200), nullable=False)
    provider_mode: Mapped[str] = mapped_column(String(10), nullable=False)
    sync_status: Mapped[str] = mapped_column(String(10), server_default=text("'ready'"), nullable=False)
    sync_error: Mapped[str | None] = mapped_column(String(200))
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"), nullable=False)
    demo_score: Mapped[int | None] = mapped_column(Integer)
    demo_template_id: Mapped[int | None] = mapped_column(ForeignKey("demo_assessment_templates.id", ondelete="RESTRICT"))
    demo_template_version: Mapped[int | None] = mapped_column(Integer)
    demo_title: Mapped[str | None] = mapped_column(String(180))
    demo_deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    demo_questions: Mapped[list | None] = mapped_column(JSONB(none_as_null=True))
    demo_answers: Mapped[list | None] = mapped_column(JSONB(none_as_null=True))
    schedule: Mapped[AssessmentSchedule] = relationship(back_populates="attempts")
    result: Mapped["AssessmentResult | None"] = relationship(back_populates="attempt", uselist=False)


class AssessmentResult(Base):
    __tablename__ = "assessment_results"
    __table_args__ = (
        UniqueConstraint("provider_mode", "provider_result_id", name="uq_assessment_result_external"),
        CheckConstraint("provider_mode IN ('demo','real')", name="valid_provider"),
        CheckConstraint("maximum_score IS NULL OR (maximum_score > 0 AND obtained_score IS NOT NULL AND obtained_score <= maximum_score)", name="valid_maximum"),
        CheckConstraint("obtained_score IS NULL OR obtained_score >= 0", name="valid_score"),
        CheckConstraint("percentage IS NULL OR percentage BETWEEN 0 AND 100", name="valid_percentage"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    attempt_id: Mapped[int] = mapped_column(ForeignKey("assessment_attempts.id", ondelete="RESTRICT"), unique=True, nullable=False)
    provider_mode: Mapped[str] = mapped_column(String(10), nullable=False)
    provider_result_id: Mapped[str] = mapped_column(String(200), nullable=False)
    obtained_score: Mapped[Decimal | None] = mapped_column(Numeric(14, 4))
    maximum_score: Mapped[Decimal | None] = mapped_column(Numeric(14, 4))
    percentage: Mapped[Decimal | None] = mapped_column(Numeric(7, 2))
    outcome: Mapped[str | None] = mapped_column(String(80))
    feedback: Mapped[str | None] = mapped_column(Text)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    source: Mapped[str] = mapped_column(String(40), nullable=False)
    attempt: Mapped[AssessmentAttempt] = relationship(back_populates="result")


class AssessmentHistory(Base):
    __tablename__ = "assessment_history"
    __table_args__ = (
        Index('ix_assessment_history_fk_actor_id', 'actor_id'),
        Index('ix_assessment_history_fk_attempt_id', 'attempt_id'),
        Index("ix_assessment_history_schedule", "schedule_id", "id"),
        Index("ix_assessment_history_created", "created_at", "id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    # No public deletion route. Pure test/disposable database cleanup may remove milestones.
    schedule_id: Mapped[int] = mapped_column(ForeignKey("assessment_schedules.id", ondelete="CASCADE"), nullable=False)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    attempt_id: Mapped[int | None] = mapped_column(ForeignKey("assessment_attempts.id", ondelete="RESTRICT"))
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    changes: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    schedule: Mapped[AssessmentSchedule] = relationship(back_populates="history")


class AssessmentException(Base):
    __tablename__ = "assessment_exceptions"
    __table_args__ = (
        Index('ix_assessment_exceptions_fk_actor_id', 'actor_id'),
        CheckConstraint("exception_type IN ('reschedule','bypass')", name="valid_type"),
        Index("ix_assessment_exceptions_schedule", "schedule_id", "id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    schedule_id: Mapped[int] = mapped_column(ForeignKey("assessment_schedules.id", ondelete="RESTRICT"), nullable=False)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    exception_type: Mapped[str] = mapped_column(String(20), nullable=False)
    original_date: Mapped[date] = mapped_column(Date, nullable=False)
    previous_date: Mapped[date] = mapped_column(Date, nullable=False)
    revised_date: Mapped[date | None] = mapped_column(Date)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class DemoAssessmentTemplate(TimestampMixin, Base):
    """Department default (sequence=0) or specific mandatory milestone definition."""
    __tablename__ = "demo_assessment_templates"
    __table_args__ = (
        UniqueConstraint("department_id", "sequence", name="uq_demo_assessment_department_sequence"),
        CheckConstraint("sequence >= 0 AND version > 0", name="valid_version"),
        CheckConstraint("duration_seconds BETWEEN 60 AND 10800", name="valid_duration"),
        Index("ix_demo_assessment_templates_updated_by", "updated_by_id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"), nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"), nullable=False)
    updated_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    questions: Mapped[list["DemoAssessmentQuestion"]] = relationship(
        back_populates="template", order_by="DemoAssessmentQuestion.position", cascade="all, delete-orphan")


class DemoAssessmentQuestion(Base):
    __tablename__ = "demo_assessment_questions"
    __table_args__ = (
        UniqueConstraint("template_id","position",name="uq_demo_question_position"),
        CheckConstraint("position >= 0 AND correct_index >= 0 AND correct_index < jsonb_array_length(options)",name="valid_answer"),
        CheckConstraint("jsonb_array_length(options) BETWEEN 2 AND 6",name="valid_options"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("demo_assessment_templates.id",ondelete="CASCADE"),nullable=False)
    position: Mapped[int] = mapped_column(Integer,nullable=False)
    prompt: Mapped[str] = mapped_column(Text,nullable=False)
    options: Mapped[list] = mapped_column(JSONB,nullable=False)
    correct_index: Mapped[int] = mapped_column(Integer,nullable=False)
    template: Mapped[DemoAssessmentTemplate] = relationship(back_populates="questions")


class DemoAssessmentChange(Base):
    __tablename__ = "demo_assessment_changes"
    __table_args__ = (
        Index("ix_demo_assessment_changes_template", "template_id", "id"),
        Index("ix_demo_assessment_changes_actor", "actor_id"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(),primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("demo_assessment_templates.id",ondelete="RESTRICT"),nullable=False)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id",ondelete="RESTRICT"),nullable=False)
    version: Mapped[int] = mapped_column(Integer,nullable=False)
    changes: Mapped[dict] = mapped_column(JSONB,nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),server_default=func.now(),nullable=False)
