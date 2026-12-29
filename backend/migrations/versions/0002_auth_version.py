"""Add server-side token revocation version to user identity.

Revision ID: 0002_auth_version
Revises: 0001_identity
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_auth_version"
down_revision = "0001_identity"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column(
        "auth_version", sa.Integer(), server_default=sa.text("1"), nullable=False
    ))
    op.create_check_constraint(op.f("ck_users_positive_auth_version"), "users", "auth_version > 0")


def downgrade() -> None:
    op.drop_constraint(op.f("ck_users_positive_auth_version"), "users", type_="check")
    op.drop_column("users", "auth_version")
