"""Normalized identity and internship organization tables."""
from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.models.assessment import AssessmentSchedule

from sqlalchemy import (
    Boolean, CheckConstraint, Date, DateTime, ForeignKey, Identity,
    Integer, String, Text, Index, func, text, true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(),
        onupdate=func.now(), nullable=False
    )


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(60), nullable=False)

    users: Mapped[list[User]] = relationship(back_populates="role", passive_deletes="all")


class Department(TimestampMixin, Base):
    __tablename__ = "departments"
    __table_args__ = (
        CheckConstraint("name = regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g') AND length(name) > 0",
                        name="normalized_name"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true(), nullable=False)

    interns: Mapped[list[InternProfile]] = relationship(
        back_populates="department", passive_deletes="all"
    )


Index("uq_departments_name_ci", func.lower(Department.name), unique=True)


class InternshipDuration(Base):
    __tablename__ = "internship_durations"
    __table_args__ = (
        CheckConstraint(
            "(unit IN ('days', 'months') AND amount IS NOT NULL AND amount > 0) "
            "OR (unit = 'custom' AND amount IS NULL)",
            name="valid_unit_amount",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    label: Mapped[str] = mapped_column(String(60), nullable=False)
    unit: Mapped[str] = mapped_column(String(10), nullable=False)
    amount: Mapped[int | None] = mapped_column(Integer)

    interns: Mapped[list[InternProfile]] = relationship(
        back_populates="duration", passive_deletes="all"
    )


class User(TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("email = lower(btrim(email)) AND length(email) > 0",
                        name="normalized_email"),
        CheckConstraint("length(btrim(full_name)) > 0", name="nonempty_name"),
        CheckConstraint("auth_version > 0", name="positive_auth_version"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(254), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true(), nullable=False)
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, server_default=true(), nullable=False
    )

    # Increment on password changes, resets, account deactivation and logout.
    # Every request compares its JWT version to the current database value.
    auth_version: Mapped[int] = mapped_column(Integer, server_default=text("1"), nullable=False)

    role: Mapped[Role] = relationship(back_populates="users")
    intern_profile: Mapped[InternProfile | None] = relationship(
        back_populates="user", passive_deletes="all"
    )


class InternProfile(TimestampMixin, Base):
    __tablename__ = "intern_profiles"
    __table_args__ = (
        CheckConstraint("end_date >= joining_date", name="valid_date_range"),
        CheckConstraint(
            "custom_duration_days IS NULL OR custom_duration_days > 0",
            name="positive_custom_duration",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), unique=True, nullable=False
    )
    department_id: Mapped[int] = mapped_column(
        ForeignKey("departments.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    duration_id: Mapped[int] = mapped_column(
        ForeignKey("internship_durations.id", ondelete="RESTRICT"),
        index=True, nullable=False
    )
    joining_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    custom_duration_days: Mapped[int | None] = mapped_column(Integer)

    user: Mapped[User] = relationship(back_populates="intern_profile")
    department: Mapped[Department] = relationship(back_populates="interns")
    duration: Mapped[InternshipDuration] = relationship(back_populates="interns")

    assessments: Mapped[list[AssessmentSchedule]] = relationship(back_populates="profile", cascade="all, delete-orphan", order_by="AssessmentSchedule.sequence")
