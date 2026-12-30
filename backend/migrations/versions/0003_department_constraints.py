"""Enforce normalized, case-insensitive department name uniqueness."""
from alembic import op
import sqlalchemy as sa

revision = "0003_department_constraints"
down_revision = "0002_auth_version"
branch_labels = None
depends_on = None


def upgrade():
    # Existing conflicting names require explicit operator review; never merge or delete.
    op.create_check_constraint(op.f("ck_departments_normalized_name"), "departments",
        "name = regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g') AND length(name) > 0")
    op.create_index("uq_departments_name_ci", "departments", [sa.text("lower(name)")], unique=True)


def downgrade():
    op.drop_index("uq_departments_name_ci", table_name="departments")
    op.drop_constraint(op.f("ck_departments_normalized_name"), "departments", type_="check")
