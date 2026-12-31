"""Project allocation, immutable finalized versions and auditable review history."""
from datetime import date, datetime
from sqlalchemy import (BigInteger, Boolean, CheckConstraint, Date, DateTime, ForeignKey,
                        Identity, Index, Integer, String, Text, UniqueConstraint, func, text)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base
from app.models.identity import TimestampMixin

STATES = ("assigned", "draft", "submitted", "under_review", "revision_required", "approved")
SUBMISSION_STATES = STATES[1:]
STATE_SQL = ",".join(repr(s) for s in STATES)
SUB_SQL = ",".join(repr(s) for s in SUBMISSION_STATES)


class Project(TimestampMixin, Base):
    __tablename__ = "projects"
    __table_args__ = (
        Index('ix_projects_fk_created_by_id', 'created_by_id'),
        CheckConstraint("length(btrim(title)) > 0 AND length(btrim(description)) > 0", name="content"),
        CheckConstraint("available_on <= original_deadline AND deadline >= original_deadline", name="dates"),
        CheckConstraint("version > 0", name="version"),
        Index("ix_projects_department_deadline", "department_id", "deadline"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    title: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text)
    objectives: Mapped[str] = mapped_column(Text)
    instructions: Mapped[str] = mapped_column(Text)
    deliverables: Mapped[str] = mapped_column(Text)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"))
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    available_on: Mapped[date] = mapped_column(Date)
    original_deadline: Mapped[date] = mapped_column(Date)
    deadline: Mapped[date] = mapped_column(Date)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"))
    department = relationship("Department")


class ProjectAssignment(TimestampMixin, Base):
    __tablename__ = "project_assignments"
    __table_args__ = (
        Index('ix_project_assignments_fk_assigned_by_id', 'assigned_by_id'),
        UniqueConstraint("project_id", "intern_profile_id", name="uq_project_assignment_owner"),
        CheckConstraint(f"status IN ({STATE_SQL})", name="status"),
        CheckConstraint("assigned_on <= original_deadline AND deadline >= original_deadline", name="dates"),
        CheckConstraint("version > 0 AND ((status = 'approved') = (completed_at IS NOT NULL))", name="version_completion"),
        Index("ix_project_assignment_intern", "intern_profile_id", "deadline"),
        Index("ix_project_assignment_status_deadline", "status", "deadline"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="RESTRICT"))
    intern_profile_id: Mapped[int] = mapped_column(ForeignKey("intern_profiles.id", ondelete="RESTRICT"))
    assigned_by_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    assigned_on: Mapped[date] = mapped_column(Date)
    original_deadline: Mapped[date] = mapped_column(Date)
    deadline: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), server_default=text("'assigned'"))
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    project: Mapped[Project] = relationship()
    profile = relationship("InternProfile")
    submissions: Mapped[list["ProjectSubmission"]] = relationship(order_by="ProjectSubmission.number", passive_deletes="all")


class ProjectSubmission(TimestampMixin, Base):
    __tablename__ = "project_submissions"
    __table_args__ = (
        UniqueConstraint("assignment_id", "number", name="uq_project_submission_number"),
        CheckConstraint(f"status IN ({SUB_SQL})", name="status"),
        CheckConstraint("number > 0 AND ((status = 'draft') = (submitted_at IS NULL))", name="lifecycle"),
        Index("uq_project_submission_draft", "assignment_id", unique=True, postgresql_where=text("status = 'draft'")),
        Index("ix_project_submissions_date", "submitted_at"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("project_assignments.id", ondelete="RESTRICT"))
    number: Mapped[int] = mapped_column(Integer)
    description: Mapped[str] = mapped_column(Text, default="")
    note: Mapped[str] = mapped_column(Text, default="")
    repository_url: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(20), server_default=text("'draft'"))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    requirements_snapshot: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    files: Mapped[list["ProjectFile"]] = relationship(order_by="ProjectFile.id", passive_deletes="all")
    reviews: Mapped[list["ProjectReview"]] = relationship(order_by="ProjectReview.id", passive_deletes="all")


class ProjectFile(Base):
    __tablename__ = "project_files"
    __table_args__ = (
        Index('ix_project_files_fk_uploader_id', 'uploader_id'),
        UniqueConstraint("submission_id", "sha256", name="uq_project_file_content"),
        CheckConstraint("size_bytes > 0 AND length(sha256) = 64", name="size_hash"),
        CheckConstraint("provider IN ('local','supabase')", name="provider"),
        CheckConstraint("validation_status IN ('quarantined','cleared','isolated_unscanned','rejected')", name="validation"),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    submission_id: Mapped[int] = mapped_column(ForeignKey("project_submissions.id", ondelete="RESTRICT"), index=True)
    original_name: Mapped[str] = mapped_column(String(180))
    storage_key: Mapped[str] = mapped_column(String(100), unique=True)
    extension: Mapped[str] = mapped_column(String(15))
    content_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    provider: Mapped[str] = mapped_column(String(15))
    validation_status: Mapped[str] = mapped_column(String(30))
    scan_engine: Mapped[str | None] = mapped_column(String(40))
    scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    uploader_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ProjectReview(Base):
    __tablename__ = "project_reviews"
    __table_args__ = (
        Index('ix_project_reviews_fk_reviewer_id', 'reviewer_id'),
        CheckConstraint("decision IN ('under_review','feedback','revision_required','approved')", name="decision"),
        CheckConstraint("(decision = 'approved') = (approved_at IS NOT NULL)", name="approval"),
        Index("uq_project_review_final", "submission_id", unique=True,
              postgresql_where=text("decision IN ('revision_required','approved')")),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    submission_id: Mapped[int] = mapped_column(ForeignKey("project_submissions.id", ondelete="RESTRICT"), index=True)
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    decision: Mapped[str] = mapped_column(String(20))
    feedback: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewer = relationship("User")


class ProjectHistory(Base):
    __tablename__ = "project_history"
    __table_args__ = (
        Index('ix_project_history_fk_actor_id', 'actor_id'),
        Index('ix_project_history_fk_submission_id', 'submission_id'),
        Index("ix_project_history_project", "project_id", "id"),
                      Index("ix_project_history_assignment", "assignment_id", "id"),)
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="RESTRICT"))
    assignment_id: Mapped[int | None] = mapped_column(ForeignKey("project_assignments.id", ondelete="RESTRICT"))
    submission_id: Mapped[int | None] = mapped_column(ForeignKey("project_submissions.id", ondelete="RESTRICT"))
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    action: Mapped[str] = mapped_column(String(32))
    changes: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ProjectStorageCleanup(Base):
    """Durable delete queue; files never become accessible via this table."""
    __tablename__ = "project_storage_cleanup"
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    storage_key: Mapped[str] = mapped_column(String(100), unique=True)
    provider: Mapped[str] = mapped_column(String(15))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
