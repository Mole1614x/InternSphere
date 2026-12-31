"""Durable recipient notifications and atomic bulk-command receipts."""
from datetime import datetime
from uuid import UUID
from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Identity, Index, Integer, String, Text, UniqueConstraint, func, true
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped,mapped_column
from app.db.base import Base

CATEGORIES=("tasks","work","assessments","projects","internship")
class Notification(Base):
    __tablename__="notifications"
    __table_args__=(UniqueConstraint("recipient_id","event_key",name="uq_notification_recipient_event"),
        CheckConstraint("priority IN (1,2)",name="valid_priority"),
        CheckConstraint("category IN ('tasks','work','assessments','projects','internship')",name="valid_category"),
        Index("ix_notifications_recipient_created","recipient_id","created_at","id"),
        Index("ix_notifications_recipient_read","recipient_id","read_at"))
    id:Mapped[int]=mapped_column(Integer,Identity(),primary_key=True)
    recipient_id:Mapped[int]=mapped_column(ForeignKey("users.id",ondelete="RESTRICT"))
    event_key:Mapped[str]=mapped_column(String(180))
    category:Mapped[str]=mapped_column(String(24))
    title:Mapped[str]=mapped_column(String(180))
    message:Mapped[str]=mapped_column(Text)
    entity_id:Mapped[int|None]=mapped_column(Integer)
    priority:Mapped[int]=mapped_column(Integer)
    route:Mapped[str]=mapped_column(String(40))
    created_at:Mapped[datetime]=mapped_column(DateTime(timezone=True),server_default=func.now())
    read_at:Mapped[datetime|None]=mapped_column(DateTime(timezone=True))

class NotificationPreference(Base):
    __tablename__="notification_preferences"
    __table_args__=(CheckConstraint("category IN ('tasks','work','assessments','projects','internship')",name="valid_category"),)
    user_id:Mapped[int]=mapped_column(ForeignKey("users.id",ondelete="RESTRICT"),primary_key=True)
    category:Mapped[str]=mapped_column(String(24),primary_key=True)
    reminders_enabled:Mapped[bool]=mapped_column(Boolean,server_default=true())
    updated_at:Mapped[datetime]=mapped_column(DateTime(timezone=True),server_default=func.now(),onupdate=func.now())

class BulkTaskOperation(Base):
    __tablename__="bulk_task_operations"
    __table_args__=(
        Index('ix_bulk_task_operations_fk_department_id', 'department_id'),
        UniqueConstraint("actor_id","request_id",name="uq_bulk_task_request"),
        CheckConstraint("operation IN ('assign','deadline','cancel')",name="valid_operation"))
    id:Mapped[int]=mapped_column(Integer,Identity(),primary_key=True)
    actor_id:Mapped[int]=mapped_column(ForeignKey("users.id",ondelete="RESTRICT"),index=True)
    request_id:Mapped[UUID]=mapped_column(PGUUID(as_uuid=True))
    request_hash:Mapped[str]=mapped_column(String(64))
    operation:Mapped[str]=mapped_column(String(20))
    department_id:Mapped[int]=mapped_column(ForeignKey("departments.id",ondelete="RESTRICT"))
    affected_task_ids:Mapped[list]=mapped_column(JSONB)
    reason:Mapped[str|None]=mapped_column(Text)
    created_at:Mapped[datetime]=mapped_column(DateTime(timezone=True),server_default=func.now())
