"""First real role-scoped APIs; later domain modules reuse these dependencies."""
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Path, Response, status
from sqlalchemy import and_, func, select

from app.api.dependencies import AdminUser, DBSession, InternUser
from app.models import AssessmentSchedule, Department, InternProfile, Role, User
from app.schemas.auth import AdminSummary, DepartmentAccountSummary, ProfilePublic, ResetPasswordRequest
from app.services.auth import serialize_profile, set_password
from app.services.timeline import organization_today
from app.core.config import get_settings
from app.core.security import verify_password

router = APIRouter(tags=["Role-scoped identity"])


@router.get("/admin/summary", response_model=AdminSummary)
def admin_summary(admin: AdminUser, db: DBSession) -> AdminSummary:
    total, active = db.execute(
        select(func.count(User.id), func.count(User.id).filter(User.is_active.is_(True)))
        .join(Role).where(Role.code == "intern")
    ).one()
    # Zero-intern departments remain visible. A profile attached to a non-intern
    # account is never counted. "Active" here means account enabled, NOT working.
    intern_role_id = select(Role.id).where(Role.code == "intern").scalar_subquery()
    rows = db.execute(
        select(
            Department.id, Department.code, Department.name, Department.is_active,
            func.count(User.id).label("total_interns"),
            func.count(User.id).filter(User.is_active.is_(True)).label("active_interns"),
        ).select_from(Department)
        .outerjoin(InternProfile, InternProfile.department_id == Department.id)
        .outerjoin(User, and_(User.id == InternProfile.user_id, User.role_id == intern_role_id))
        .group_by(Department.id, Department.code, Department.name, Department.is_active)
        .order_by(Department.name, Department.id)
    ).mappings()
    today = organization_today()
    upcoming, ongoing, completed = db.execute(select(
        func.count().filter(InternProfile.joining_date > today),
        func.count().filter(and_(InternProfile.joining_date <= today, InternProfile.end_date >= today)),
        func.count().filter(InternProfile.end_date < today),
    ).select_from(InternProfile).join(User).join(Role).where(Role.code == "intern")).one()
    assessment_upcoming, due, overdue = db.execute(select(
        func.count().filter(AssessmentSchedule.scheduled_date > today),
        func.count().filter(AssessmentSchedule.scheduled_date == today),
        func.count().filter(AssessmentSchedule.scheduled_date < today),
    ).select_from(AssessmentSchedule).join(InternProfile).join(User).join(Role).where(
        Role.code == "intern", AssessmentSchedule.status == "scheduled")).one()
    return AdminSummary(
        total_interns=total, active_interns=active, inactive_interns=total-active,
        departments=[DepartmentAccountSummary(**row) for row in rows],
        as_of=datetime.now(timezone.utc), organization_date=today, organization_timezone=get_settings().organization_timezone,
        upcoming_internships=upcoming, ongoing_internships=ongoing, completed_internships=completed,
        upcoming_assessments=assessment_upcoming, due_assessments=due, overdue_assessments=overdue,
    )


@router.get("/intern/profile", response_model=ProfilePublic)
def intern_profile(intern: InternUser) -> ProfilePublic:
    # Ownership comes from the JWT-authenticated account, never a supplied ID.
    if intern.intern_profile is None:
        raise HTTPException(status_code=404, detail="Internship profile not configured.")
    return serialize_profile(intern.intern_profile)


@router.post("/admin/interns/{user_id}/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_intern_password(payload: ResetPasswordRequest, admin: AdminUser, db: DBSession,
                          user_id: int = Path(gt=0, le=2147483647)) -> Response:
    target = db.scalar(select(User).join(Role)
                       .where(User.id == user_id, Role.code == "intern")
                       .with_for_update(of=User).execution_options(populate_existing=True))
    if target is None:
        raise HTTPException(status_code=404, detail="Intern not found.")
    new = payload.new_password.get_secret_value()
    if verify_password(new, target.password_hash):
        raise HTTPException(status_code=400, detail="Choose a different temporary password.")
    set_password(target, new, temporary=True)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
