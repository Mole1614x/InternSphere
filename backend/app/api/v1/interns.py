"""Atomic administrator onboarding and account lifecycle."""
from typing import Literal
from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload, selectinload

from app.api.dependencies import AdminUser, DBSession
from app.core.security import hash_password
from app.models import Department, InternProfile, InternshipDuration, Role, User
from app.schemas.auth import UserPublic
from app.schemas.organization import DatePreview, DurationPublic, InternPatch, InternRegistration, Page
from app.services.auth import normalize_email, revoke_sessions, serialize_user
from app.services.assessments import reconcile_schedule
from app.services.timeline import calculate_end_date, organization_today, timeline

router = APIRouter(prefix="/admin", tags=["Intern management"])


def department_for_assignment(db, department_id):
    department = db.scalar(select(Department).where(Department.id == department_id).with_for_update())
    if department is None:
        raise HTTPException(422, "Department does not exist.")
    if not department.is_active:
        raise HTTPException(409, "Inactive departments cannot receive new assignments.")
    return department


def duration_and_end(db, duration_id, joining, custom):
    duration = db.get(InternshipDuration, duration_id)
    if duration is None:
        raise HTTPException(422, "Unknown internship duration.")
    try:
        end = calculate_end_date(joining, duration.unit, duration.amount, custom)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    return duration, end


def intern_query():
    return (select(User).join(Role).join(InternProfile, User.id == InternProfile.user_id)
            .where(Role.code == "intern"))


def with_profile(stmt):
    return stmt.options(joinedload(User.role), selectinload(User.intern_profile).joinedload(InternProfile.department),
                        selectinload(User.intern_profile).joinedload(InternProfile.duration),
                        selectinload(User.intern_profile).selectinload(InternProfile.assessments))


def find_intern(db, user_id, *, lock=False):
    stmt = intern_query().where(User.id == user_id)
    if lock:
        stmt = stmt.with_for_update(of=User).execution_options(populate_existing=True)
    user = db.scalar(with_profile(stmt))
    if user is None:
        raise HTTPException(404, "Intern not found.")
    return user


def commit(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Account could not be saved; check duplicate email or conflicting records.") from None


@router.get("/internship-durations", response_model=list[DurationPublic])
def list_durations(admin: AdminUser, db: DBSession):
    return list(db.scalars(select(InternshipDuration).order_by(InternshipDuration.id)))


@router.post("/internship-date-preview")
def date_preview(payload: DatePreview, admin: AdminUser, db: DBSession):
    _, end = duration_and_end(db, payload.duration_id, payload.joining_date, payload.custom_duration_days)
    return {"end_date": end, **timeline(payload.joining_date, end, organization_today())}


@router.get("/interns", response_model=Page[UserPublic])
def list_interns(admin: AdminUser, db: DBSession, q: str = Query("", max_length=254),
                 department_id: int | None = None, is_active: bool | None = None,
                 internship_status: Literal["upcoming", "ongoing", "completed"] | None = None,
                 page: int = Query(1, ge=1, le=100000), page_size: int = Query(20, ge=1, le=100)):
    filters = []
    if q.strip():
        filters.append(or_(User.full_name.icontains(q.strip(), autoescape=True), User.email.icontains(q.strip(), autoescape=True)))
    if department_id is not None:
        filters.append(InternProfile.department_id == department_id)
    if is_active is not None:
        filters.append(User.is_active == is_active)
    today = organization_today()
    if internship_status == "upcoming":
        filters.append(InternProfile.joining_date > today)
    elif internship_status == "completed":
        filters.append(InternProfile.end_date < today)
    elif internship_status == "ongoing":
        filters.extend([InternProfile.joining_date <= today, InternProfile.end_date >= today])
    stmt = intern_query().where(*filters)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    users = db.scalars(with_profile(stmt).order_by(User.full_name, User.id)
                       .offset((page - 1) * page_size).limit(page_size))
    return Page(items=[serialize_user(user) for user in users], total=total, page=page, page_size=page_size)


@router.post("/interns", response_model=UserPublic, status_code=201)
def register_intern(payload: InternRegistration, admin: AdminUser, db: DBSession):
    email = normalize_email(payload.email)
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise HTTPException(409, "Email is already registered.")
    department = department_for_assignment(db, payload.department_id)
    duration, end = duration_and_end(db, payload.duration_id, payload.joining_date, payload.custom_duration_days)
    role = db.scalar(select(Role).where(Role.code == "intern"))
    if role is None:
        raise HTTPException(503, "Intern role is not configured.")
    user = User(role=role, email=email, full_name=payload.full_name, is_active=payload.is_active,
                password_hash=hash_password(payload.password.get_secret_value()), must_change_password=True)
    user.intern_profile = InternProfile(department=department, duration=duration,
                                        joining_date=payload.joining_date, end_date=end,
                                        custom_duration_days=payload.custom_duration_days)
    reconcile_schedule(user.intern_profile, payload.joining_date, end, organization_today(), admin.id)
    db.add(user)
    commit(db)
    return serialize_user(user)


@router.get("/interns/{user_id}", response_model=UserPublic)
def intern_detail(user_id: int, admin: AdminUser, db: DBSession):
    return serialize_user(find_intern(db, user_id))


@router.patch("/interns/{user_id}", response_model=UserPublic)
def edit_intern(user_id: int, payload: InternPatch, admin: AdminUser, db: DBSession):
    user = find_intern(db, user_id, lock=True)
    profile = user.intern_profile
    fields = payload.model_dump(exclude_unset=True)
    if "department_id" in fields and fields["department_id"] != profile.department_id:
        profile.department = department_for_assignment(db, fields["department_id"])
    if {"joining_date", "duration_id", "custom_duration_days"} & fields.keys():
        joining = fields.get("joining_date", profile.joining_date)
        duration_id = fields.get("duration_id", profile.duration_id)
        custom = fields.get("custom_duration_days", profile.custom_duration_days if duration_id == profile.duration_id else None)
        duration, end = duration_and_end(db, duration_id, joining, custom)
        reconcile_schedule(profile, joining, end, organization_today(), admin.id)
        profile.joining_date, profile.end_date, profile.duration = joining, end, duration
        profile.custom_duration_days = custom
    if "full_name" in fields:
        user.full_name = fields["full_name"]
    email = normalize_email(fields["email"]) if "email" in fields else user.email
    active = fields.get("is_active", user.is_active)
    if email != user.email or active != user.is_active:
        revoke_sessions(user)
    if user.is_active and not active:
        from app.services.work import close_on_deactivation
        close_on_deactivation(db, user, admin)
    user.email, user.is_active = email, active
    commit(db)
    return serialize_user(user)
