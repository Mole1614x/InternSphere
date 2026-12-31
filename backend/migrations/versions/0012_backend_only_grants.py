"""Remove direct client-role access from InternSphere application tables.

Revision ID: 0012_backend_only_grants
Revises: 0011_demo_assessment_engine
"""
from alembic import op
import sqlalchemy as sa

revision = "0012_backend_only_grants"
down_revision = "0011_demo_assessment_engine"
branch_labels = None
depends_on = None

# Explicit scope: do not touch Supabase auth/storage or unrelated public tables.
TABLES = (
    "alembic_version", "roles", "departments", "internship_durations", "users",
    "intern_profiles", "task_assignments", "task_history", "bulk_task_operations",
    "work_policies", "attendance", "work_sessions", "work_breaks", "work_status_history",
    "assessment_schedules", "assessment_attempts", "assessment_results",
    "assessment_exceptions", "assessment_history", "demo_assessment_templates",
    "demo_assessment_questions", "demo_assessment_changes", "projects",
    "project_assignments", "project_submissions", "project_files", "project_reviews",
    "project_history", "project_storage_cleanup", "notifications", "notification_preferences",
)


def upgrade():
    db = op.get_bind()
    # The backend and Alembic use the same database-owner credentials. Supabase's
    # API roles are not the application roles; neither role needs SQL access.
    roles = db.execute(sa.text(
        "SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')"
    )).scalars().all()
    quote = db.dialect.identifier_preparer.quote
    grantees = ", ".join(["PUBLIC"] + [quote(role) for role in roles])
    for table in TABLES:
        name = "public." + quote(table)
        op.execute(sa.text(f"ALTER TABLE {name} ENABLE ROW LEVEL SECURITY"))
        op.execute(sa.text(f"REVOKE ALL PRIVILEGES ON TABLE {name} FROM {grantees}"))
        # Identity/serial sequences are independently grantable. Restrict only
        # sequences owned by this table, never the provider's entire schema.
        sequences = db.execute(sa.text("""
            SELECT ns.nspname, seq.relname
            FROM pg_class AS seq
            JOIN pg_namespace AS ns ON ns.oid = seq.relnamespace
            JOIN pg_depend AS dep ON dep.objid = seq.oid
            WHERE seq.relkind = 'S' AND dep.classid = 'pg_class'::regclass
              AND dep.refclassid = 'pg_class'::regclass
              AND dep.refobjid = to_regclass(:name) AND dep.deptype IN ('a','i')
        """), {"name": name}).all()
        for schema, sequence in sequences:
            op.execute(sa.text(
                f"REVOKE ALL PRIVILEGES ON SEQUENCE {quote(schema)}.{quote(sequence)} FROM {grantees}"
            ))


def downgrade():
    # Deliberately preserve security hardening on an application-compatible
    # downgrade. Original provider ACLs are not safe to reconstruct or broaden.
    pass
