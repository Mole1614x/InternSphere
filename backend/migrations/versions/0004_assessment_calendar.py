"""Persistent assessment schedules, including backfill of Phase 1 profiles."""
from alembic import op
import sqlalchemy as sa

revision = "0004_assessment_calendar"
down_revision = "0003_department_constraints"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("assessment_schedules",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("intern_profile_id", sa.Integer(), nullable=False),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("milestone_day", sa.Integer(), nullable=False),
        sa.Column("scheduled_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(20), server_default=sa.text("'scheduled'"), nullable=False),
        sa.Column("external_reference", sa.String(200)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assessment_schedules")),
        sa.ForeignKeyConstraint(["intern_profile_id"], ["intern_profiles.id"], ondelete="RESTRICT",
            name=op.f("fk_assessment_schedules_intern_profile_id_intern_profiles")),
        sa.UniqueConstraint("intern_profile_id", "sequence", name="uq_assessment_schedules_profile_sequence"),
        sa.CheckConstraint("sequence > 0 AND milestone_day = sequence * 15", name=op.f("ck_assessment_schedules_valid_milestone")),
        sa.CheckConstraint("status IN ('scheduled', 'completed')", name=op.f("ck_assessment_schedules_valid_status")),
    )
    op.create_index("ix_assessment_schedules_status_date", "assessment_schedules", ["status", "scheduled_date"])
    op.execute("""
        INSERT INTO assessment_schedules (intern_profile_id, sequence, milestone_day, scheduled_date)
        SELECT p.id, milestone / 15, milestone, p.joining_date + (milestone - 1)
        FROM intern_profiles p
        CROSS JOIN LATERAL generate_series(15, (p.end_date - p.joining_date) + 1, 15) AS milestone
    """)


def downgrade():
    # Only use on disposable or backed-up databases; this removes assessment history.
    op.drop_index("ix_assessment_schedules_status_date", table_name="assessment_schedules")
    op.drop_table("assessment_schedules")
