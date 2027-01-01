"""Idempotent fictional evaluator dataset; refuse remote or production databases."""
import os
from datetime import timedelta
from secrets import token_urlsafe
from uuid import uuid4

from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.connection import get_session_factory
from app.models import Department, InternProfile, InternshipDuration, Role, User, TaskAssignment, TaskHistory
from app.services.assessments import reconcile_schedule
from app.services.timeline import organization_today, calculate_end_date

ADMIN_EMAIL = "admin@intersphere.example.com"
INTERN_EMAIL = "intern@intersphere.example.com"


def seed(db, settings, admin_password, intern_password):
    if not settings.isolated_database() or settings.postgres_db != "intersphere_demo":
        raise RuntimeError("Demo seed requires an isolated intersphere_demo loopback database.")
    if admin_password == intern_password:
        raise ValueError("Choose distinct demo passwords.")
    db.execute(text("SELECT pg_advisory_xact_lock(8102027)"))
    existing = set(db.scalars(select(User.email).where(User.email.in_((ADMIN_EMAIL, INTERN_EMAIL)))))
    if existing == {ADMIN_EMAIL, INTERN_EMAIL}:
        return False
    if db.scalar(select(User.id).limit(1)) is not None:
        raise RuntimeError("Refusing to seed a non-empty database.")
    roles = {r.code:r for r in db.scalars(select(Role))}
    departments = list(db.scalars(select(Department).where(Department.is_active.is_(True)).order_by(Department.id)))
    duration = db.scalar(select(InternshipDuration).where(InternshipDuration.unit == "days", InternshipDuration.amount == 60))
    if len(departments) != 6 or duration is None:
        raise RuntimeError("Run migrations before seeding the six demo departments.")
    admin = User(role=roles["admin"], email=ADMIN_EMAIL, full_name="Demo Administrator",
                 password_hash=hash_password(admin_password), must_change_password=True)
    db.add(admin)
    db.flush()
    today = organization_today()
    joining = today - timedelta(days=20)
    end = calculate_end_date(joining, duration.unit, duration.amount, None)
    for index, department in enumerate(departments):
        user = User(role=roles["intern"], email=INTERN_EMAIL if index == 0 else f"sample{index+1}@intersphere.example.com",
                    full_name=f"Demo Intern · {department.name}", must_change_password=True,
                    password_hash=hash_password(intern_password if index == 0 else token_urlsafe(32)))
        profile = InternProfile(department=department, duration=duration, joining_date=joining, end_date=end)
        user.intern_profile = profile
        reconcile_schedule(profile, joining, end, today, admin.id)
        db.add(user)
        db.flush()
        for title, period in (("Review the department learning materials", "morning"),
                              ("Prepare a short progress summary", "evening")):
            task = TaskAssignment(title=title, description="Fictional evaluator task; update progress in your workspace.",
                intern_user_id=user.id, department_id=department.id, assigned_by_id=admin.id,
                assigned_date=today, scheduled_date=today, due_date=today+timedelta(days=1),
                period=period, priority="medium", status="not_started", request_id=uuid4(), request_hash="0"*64)
            db.add(task)
            db.flush()
            db.add(TaskHistory(task_id=task.id, actor_id=admin.id, intern_user_id=user.id,
                               action="created", new_status="not_started", changes={"demo_seed": True}))
    db.commit()
    return True


def main():
    if os.environ.get("DEMO_SEED_ENABLED") != "1":
        return
    settings = get_settings()
    if not settings.isolated_database() or settings.postgres_db != "intersphere_demo":
        raise RuntimeError("Demo seed requires an isolated intersphere_demo loopback database.")
    with get_session_factory()() as db:
        seed(db, settings, os.environ["DEMO_ADMIN_PASSWORD"], os.environ["DEMO_INTERN_PASSWORD"])


if __name__ == "__main__":
    main()
