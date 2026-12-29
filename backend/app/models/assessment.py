"""Persistent assessment milestones independent of any external provider."""
from datetime import date
from sqlalchemy import CheckConstraint, Date, ForeignKey, Identity, Integer, String, UniqueConstraint, Index, text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.identity import InternProfile, TimestampMixin


class AssessmentSchedule(TimestampMixin, Base):
    __tablename__ = "assessment_schedules"
    __table_args__ = (
        UniqueConstraint("intern_profile_id", "sequence", name="uq_assessment_schedules_profile_sequence"),
        CheckConstraint("sequence > 0 AND milestone_day = sequence * 15", name="valid_milestone"),
        CheckConstraint("status IN ('scheduled', 'completed')", name="valid_status"),
        Index("ix_assessment_schedules_status_date", "status", "scheduled_date"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    intern_profile_id: Mapped[int] = mapped_column(ForeignKey("intern_profiles.id", ondelete="RESTRICT"), nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    milestone_day: Mapped[int] = mapped_column(Integer, nullable=False)
    scheduled_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(20), server_default=text("'scheduled'"), nullable=False)
    external_reference: Mapped[str | None] = mapped_column(String(200))
    profile: Mapped[InternProfile] = relationship(back_populates="assessments")
