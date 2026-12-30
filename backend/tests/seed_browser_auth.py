"""Seed only the disposable browser CI database, never a normal deployment."""
import os
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.connection import get_session_factory
from app.services.assessments import reconcile_schedule
from app.models import Department, InternProfile, InternshipDuration, Role, User


def main():
    settings = get_settings()
    if os.environ.get("RUN_AUTH_E2E") != "1" or settings.postgres_db != "intersphere_browser_ci":
        raise RuntimeError("Browser seed is limited to the disposable CI database.")
    with get_session_factory()() as db:
        for role, name, email, env in (
            ("admin", "Browser Administrator", "browser-admin@example.com", "AUTH_E2E_ADMIN_PASSWORD"),
            ("intern", "Browser Intern", "browser-intern@example.com", "AUTH_E2E_INTERN_PASSWORD"),
        ):
            role_id = db.scalar(select(Role.id).where(Role.code == role))
            user = User(role_id=role_id, full_name=name, email=email,
                        password_hash=hash_password(os.environ[env]),
                        is_active=True, must_change_password=role == "intern")
            db.add(user)
            db.flush()
            if role == "intern":
                department = db.scalar(select(Department.id).where(Department.code == "artificial_intelligence"))
                duration = db.scalar(select(InternshipDuration.id).where(InternshipDuration.code == "60_days"))
                start = datetime.now(ZoneInfo(settings.organization_timezone)).date() - timedelta(days=20)
                profile=InternProfile(user_id=user.id, department_id=department, duration_id=duration,
                                     joining_date=start, end_date=start + timedelta(days=59))
                reconcile_schedule(profile,start,start+timedelta(days=59),start+timedelta(days=20))
                db.add(profile)
        db.commit()


if __name__ == "__main__":
    main()
