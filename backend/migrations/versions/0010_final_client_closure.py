"""Explicit pending tasks, verified scan metadata and foreign key coverage.

Revision ID: 0010_final_client_closure
Revises: 0009_analytics_notifications
"""
from alembic import op
import sqlalchemy as sa

revision = "0010_final_client_closure"
down_revision = "0009_analytics_notifications"
branch_labels = None
depends_on = None

INDEXES = (('ix_assessment_attempts_fk_schedule_id_intern_profile_id', 'assessment_attempts', ('schedule_id', 'intern_profile_id')), ('ix_assessment_exceptions_fk_actor_id', 'assessment_exceptions', ('actor_id',)), ('ix_assessment_history_fk_actor_id', 'assessment_history', ('actor_id',)), ('ix_assessment_history_fk_attempt_id', 'assessment_history', ('attempt_id',)), ('ix_attendance_fk_corrected_by_id', 'attendance', ('corrected_by_id',)), ('ix_attendance_fk_policy_id', 'attendance', ('policy_id',)), ('ix_work_policies_fk_actor_id', 'work_policies', ('actor_id',)), ('ix_work_sessions_fk_attendance_id_intern_user_id', 'work_sessions', ('attendance_id', 'intern_user_id')), ('ix_work_status_history_fk_session_id', 'work_status_history', ('session_id',)), ('ix_bulk_task_operations_fk_department_id', 'bulk_task_operations', ('department_id',)), ('ix_project_assignments_fk_assigned_by_id', 'project_assignments', ('assigned_by_id',)), ('ix_project_files_fk_uploader_id', 'project_files', ('uploader_id',)), ('ix_project_history_fk_actor_id', 'project_history', ('actor_id',)), ('ix_project_history_fk_submission_id', 'project_history', ('submission_id',)), ('ix_project_reviews_fk_reviewer_id', 'project_reviews', ('reviewer_id',)), ('ix_projects_fk_created_by_id', 'projects', ('created_by_id',)), ('ix_task_history_fk_actor_id', 'task_history', ('actor_id',)))
OLD = "'not_started','in_progress','blocked','completed','cancelled'"
NEW = "'not_started','in_progress','pending','blocked','completed','cancelled'"
CHECKS = (
    ("task_assignments","ck_task_assignments_valid_status","status IN ({})"),
    ("task_history","ck_task_history_valid_previous_status","previous_status IS NULL OR previous_status IN ({})"),
    ("task_history","ck_task_history_valid_new_status","new_status IN ({})"),
)
def task_checks(values):
    for table,name,expr in CHECKS:
        op.drop_constraint(op.f(name),table,type_="check")
        op.create_check_constraint(op.f(name),table,expr.format(values))

def file_check(values):
    name=op.f("ck_project_files_validation")
    op.drop_constraint(name,"project_files",type_="check")
    op.create_check_constraint(name,"project_files","validation_status IN ("+values+")")

def upgrade():
    task_checks(NEW)
    file_check("'quarantined','cleared','isolated_unscanned','rejected'")
    op.add_column("project_files",sa.Column("scan_engine",sa.String(40),nullable=True))
    op.add_column("project_files",sa.Column("scanned_at",sa.DateTime(timezone=True),nullable=True))
    for name,table,columns in INDEXES:
        op.create_index(name,table,list(columns))

def downgrade():
    # Reject a lossy downgrade once the new domain state or scan evidence exists.
    db=op.get_bind()
    if db.execute(sa.text("SELECT EXISTS(SELECT 1 FROM task_assignments WHERE status='pending') OR EXISTS(SELECT 1 FROM task_history WHERE previous_status='pending' OR new_status='pending') OR EXISTS(SELECT 1 FROM project_files WHERE validation_status='rejected' OR scanned_at IS NOT NULL)")).scalar():
        raise RuntimeError("Rollback would discard pending task history or scan evidence; restore application compatibility instead.")
    for name,table,_ in reversed(INDEXES):
        op.drop_index(name,table_name=table)
    op.drop_column("project_files","scanned_at")
    op.drop_column("project_files","scan_engine")
    file_check("'quarantined','cleared','isolated_unscanned'")
    task_checks(OLD)
