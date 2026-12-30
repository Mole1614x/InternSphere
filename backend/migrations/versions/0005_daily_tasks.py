"""Daily task assignments and immutable history

Revision ID: 0005_daily_tasks
Revises: 0004_assessment_calendar
Create Date: 2026-12-30 11:48:34.951536
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0005_daily_tasks'
down_revision: Union[str, Sequence[str], None] = '0004_assessment_calendar'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('task_assignments',
    sa.Column('id', sa.Integer(), sa.Identity(always=False), nullable=False),
    sa.Column('title', sa.String(length=180), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('intern_user_id', sa.Integer(), nullable=False),
    sa.Column('assigned_by_id', sa.Integer(), nullable=False),
    sa.Column('department_id', sa.Integer(), nullable=False),
    sa.Column('assigned_date', sa.Date(), nullable=False),
    sa.Column('scheduled_date', sa.Date(), nullable=False),
    sa.Column('due_date', sa.Date(), nullable=False),
    sa.Column('period', sa.String(length=10), nullable=False),
    sa.Column('priority', sa.String(length=10), nullable=False),
    sa.Column('status', sa.String(length=20), server_default=sa.text("'not_started'"), nullable=False),
    sa.Column('remarks', sa.Text(), nullable=True),
    sa.Column('blocker_reason', sa.Text(), nullable=True),
    sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('version', sa.Integer(), server_default=sa.text('1'), nullable=False),
    sa.Column('request_id', sa.UUID(), nullable=False),
    sa.Column('request_hash', sa.String(length=64), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("(status = 'blocked' AND blocker_reason IS NOT NULL AND length(btrim(blocker_reason)) >= 5) OR (status <> 'blocked' AND blocker_reason IS NULL)", name=op.f('ck_task_assignments_blocker_consistency')),
    sa.CheckConstraint("(status = 'completed') = (completed_at IS NOT NULL)", name=op.f('ck_task_assignments_completion_consistency')),
    sa.CheckConstraint("period IN ('morning','evening')", name=op.f('ck_task_assignments_valid_period')),
    sa.CheckConstraint("priority IN ('low','medium','high','urgent')", name=op.f('ck_task_assignments_valid_priority')),
    sa.CheckConstraint("status IN ('not_started','in_progress','blocked','completed','cancelled')", name=op.f('ck_task_assignments_valid_status')),
    sa.CheckConstraint('assigned_date <= scheduled_date AND scheduled_date <= due_date', name=op.f('ck_task_assignments_valid_dates')),
    sa.CheckConstraint('length(btrim(title)) > 0 AND length(btrim(description)) > 0', name=op.f('ck_task_assignments_nonempty_content')),
    sa.CheckConstraint('version > 0', name=op.f('ck_task_assignments_positive_version')),
    sa.ForeignKeyConstraint(['assigned_by_id'], ['users.id'], name=op.f('fk_task_assignments_assigned_by_id_users'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['department_id'], ['departments.id'], name=op.f('fk_task_assignments_department_id_departments'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['intern_user_id'], ['intern_profiles.user_id'], name=op.f('fk_task_assignments_intern_user_id_intern_profiles'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_task_assignments')),
    sa.UniqueConstraint('assigned_by_id', 'request_id', name='uq_task_assignments_request')
    )
    op.create_index('ix_tasks_department_status', 'task_assignments', ['department_id', 'status'], unique=False)
    op.create_index('ix_tasks_intern_schedule', 'task_assignments', ['intern_user_id', 'scheduled_date', 'id'], unique=False)
    op.create_index('ix_tasks_status_due', 'task_assignments', ['status', 'due_date'], unique=False)
    op.create_table('task_history',
    sa.Column('id', sa.Integer(), sa.Identity(always=False), nullable=False),
    sa.Column('task_id', sa.Integer(), nullable=False),
    sa.Column('actor_id', sa.Integer(), nullable=False),
    sa.Column('intern_user_id', sa.Integer(), nullable=False),
    sa.Column('action', sa.String(length=20), nullable=False),
    sa.Column('previous_status', sa.String(length=20), nullable=True),
    sa.Column('new_status', sa.String(length=20), nullable=False),
    sa.Column('remarks', sa.Text(), nullable=True),
    sa.Column('blocker_reason', sa.Text(), nullable=True),
    sa.Column('changes', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'::jsonb"), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("action IN ('created','edited','reassigned','status_changed','remarked','cancelled')", name=op.f('ck_task_history_valid_action')),
    sa.CheckConstraint("new_status IN ('not_started','in_progress','blocked','completed','cancelled')", name=op.f('ck_task_history_valid_new_status')),
    sa.CheckConstraint("previous_status IS NULL OR previous_status IN ('not_started','in_progress','blocked','completed','cancelled')", name=op.f('ck_task_history_valid_previous_status')),
    sa.ForeignKeyConstraint(['actor_id'], ['users.id'], name=op.f('fk_task_history_actor_id_users'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['intern_user_id'], ['intern_profiles.user_id'], name=op.f('fk_task_history_intern_user_id_intern_profiles'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['task_id'], ['task_assignments.id'], name=op.f('fk_task_history_task_id_task_assignments'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_task_history'))
    )
    op.create_index('ix_task_history_intern_id', 'task_history', ['intern_user_id', 'id'], unique=False)
    op.create_index('ix_task_history_task_id', 'task_history', ['task_id', 'id'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_task_history_task_id', table_name='task_history')
    op.drop_index('ix_task_history_intern_id', table_name='task_history')
    op.drop_table('task_history')
    op.drop_index('ix_tasks_status_due', table_name='task_assignments')
    op.drop_index('ix_tasks_intern_schedule', table_name='task_assignments')
    op.drop_index('ix_tasks_department_status', table_name='task_assignments')
    op.drop_table('task_assignments')
