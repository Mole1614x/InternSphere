"""Opt-in, noninteractive first administrator setup using private environment variables."""
import os
import sys

from sqlalchemy import select, text
from app.db.connection import get_session_factory
from app.models import Role, User
from app.schemas.auth import AdminCreateRequest
from app.services.auth import create_admin


def main() -> int:
    keys = ("BOOTSTRAP_ADMIN_EMAIL", "BOOTSTRAP_ADMIN_NAME", "BOOTSTRAP_ADMIN_PASSWORD")
    values = [os.environ.get(key) for key in keys]
    if not any(values):
        return 0
    if not all(values):
        print("Administrator bootstrap requires all three settings.", file=sys.stderr)
        return 1
    try:
        with get_session_factory()() as db:
            db.execute(text("SELECT pg_advisory_xact_lock(817403219)"))
            if db.scalar(select(User.id).join(Role, User.role_id == Role.id).where(Role.code == "admin").limit(1)) is not None:
                print("Administrator already exists; bootstrap skipped.")
                return 0
            request = AdminCreateRequest(email=values[0], full_name=values[1], password=values[2])
            create_admin(db, request)
            print("Initial administrator created.")
    except Exception:
        print("Administrator bootstrap failed; check private settings and database.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
