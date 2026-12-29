"""Create identity and organization tables with required lookup records.

Revision ID: 0001_identity
Revises:
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_identity"
down_revision = None
branch_labels = None
depends_on = None


def timestamps() -> tuple[sa.Column, sa.Column]:
    return (
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def upgrade() -> None:
    op.create_table(
        "roles",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("code", sa.String(30), nullable=False),
        sa.Column("name", sa.String(60), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_roles")),
        sa.UniqueConstraint("code", name=op.f("uq_roles_code")),
    )
    op.create_table(
        "departments",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("code", sa.String(40), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        *timestamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_departments")),
        sa.UniqueConstraint("code", name=op.f("uq_departments_code")),
        sa.UniqueConstraint("name", name=op.f("uq_departments_name")),
    )
    op.create_table(
        "internship_durations",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("code", sa.String(30), nullable=False),
        sa.Column("label", sa.String(60), nullable=False),
        sa.Column("unit", sa.String(10), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_internship_durations")),
        sa.UniqueConstraint("code", name=op.f("uq_internship_durations_code")),
        sa.CheckConstraint(
            "(unit IN ('days', 'months') AND amount IS NOT NULL AND amount > 0) "
            "OR (unit = 'custom' AND amount IS NULL)",
            name=op.f("ck_internship_durations_valid_unit_amount"),
        ),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("role_id", sa.Integer(), nullable=False),
        sa.Column("full_name", sa.String(150), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("must_change_password", sa.Boolean(), server_default=sa.true(), nullable=False),
        *timestamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], ondelete="RESTRICT",
                                name=op.f("fk_users_role_id_roles")),
        sa.UniqueConstraint("email", name=op.f("uq_users_email")),
        sa.CheckConstraint("email = lower(btrim(email)) AND length(email) > 0",
                           name=op.f("ck_users_normalized_email")),
        sa.CheckConstraint("length(btrim(full_name)) > 0", name=op.f("ck_users_nonempty_name")),
    )
    op.create_index(op.f("ix_users_role_id"), "users", ["role_id"])
    op.create_table(
        "intern_profiles",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("department_id", sa.Integer(), nullable=False),
        sa.Column("duration_id", sa.Integer(), nullable=False),
        sa.Column("joining_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("custom_duration_days", sa.Integer(), nullable=True),
        *timestamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_intern_profiles")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f("fk_intern_profiles_user_id_users")),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="RESTRICT",
                                name=op.f("fk_intern_profiles_department_id_departments")),
        sa.ForeignKeyConstraint(["duration_id"], ["internship_durations.id"], ondelete="RESTRICT",
                                name=op.f("fk_intern_profiles_duration_id_internship_durations")),
        sa.UniqueConstraint("user_id", name=op.f("uq_intern_profiles_user_id")),
        sa.CheckConstraint("end_date >= joining_date", name=op.f("ck_intern_profiles_valid_date_range")),
        sa.CheckConstraint("custom_duration_days IS NULL OR custom_duration_days > 0",
                           name=op.f("ck_intern_profiles_positive_custom_duration")),
    )
    op.create_index(op.f("ix_intern_profiles_department_id"), "intern_profiles", ["department_id"])
    op.create_index(op.f("ix_intern_profiles_duration_id"), "intern_profiles", ["duration_id"])

    # Only organization-wide lookup records. No demo or real user account passwords.
    roles = sa.table("roles", sa.column("code", sa.String()), sa.column("name", sa.String()))
    op.bulk_insert(roles, [
        {"code": "admin", "name": "Administrator"},
        {"code": "intern", "name": "Intern"},
    ])
    departments = sa.table("departments", sa.column("code", sa.String()), sa.column("name", sa.String()))
    op.bulk_insert(departments, [
        {"code": "artificial_intelligence", "name": "Artificial Intelligence"},
        {"code": "chip_design", "name": "Chip Design"},
        {"code": "quantum_computing", "name": "Quantum Computing"},
        {"code": "data_science", "name": "Data Science"},
        {"code": "data_analytics", "name": "Data Analytics"},
        {"code": "business_development", "name": "Business Development"},
    ])
    durations = sa.table(
        "internship_durations", sa.column("code", sa.String()), sa.column("label", sa.String()),
        sa.column("unit", sa.String()), sa.column("amount", sa.Integer())
    )
    op.bulk_insert(durations, [
        {"code": "15_days", "label": "15 days", "unit": "days", "amount": 15},
        {"code": "30_days", "label": "30 days", "unit": "days", "amount": 30},
        {"code": "60_days", "label": "60 days", "unit": "days", "amount": 60},
        {"code": "2_months", "label": "2 months", "unit": "months", "amount": 2},
        {"code": "3_months", "label": "3 months", "unit": "months", "amount": 3},
        {"code": "6_months", "label": "6 months", "unit": "months", "amount": 6},
        {"code": "custom_days", "label": "Custom duration", "unit": "custom", "amount": None},
    ])


def downgrade() -> None:
    # Destructive: only execute with an appropriate backup or disposable database.
    op.drop_index(op.f("ix_intern_profiles_duration_id"), table_name="intern_profiles")
    op.drop_index(op.f("ix_intern_profiles_department_id"), table_name="intern_profiles")
    op.drop_table("intern_profiles")
    op.drop_index(op.f("ix_users_role_id"), table_name="users")
    op.drop_table("users")
    op.drop_table("internship_durations")
    op.drop_table("departments")
    op.drop_table("roles")
