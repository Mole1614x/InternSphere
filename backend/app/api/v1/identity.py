"""First real role-scoped APIs; later domain modules reuse these dependencies."""
from fastapi import APIRouter, HTTPException, Path, Response, status
from sqlalchemy import func, select

from app.api.dependencies import AdminUser, DBSession, InternUser
from app.models import Role, User
from app.schemas.auth import AdminSummary, ProfilePublic, ResetPasswordRequest
from app.services.auth import serialize_profile, set_password
from app.core.security import verify_password

router = APIRouter(tags=["Role-scoped identity"])


@router.get("/admin/summary", response_model=AdminSummary)
def admin_summary(admin: AdminUser, db: DBSession) -> AdminSummary:
    total, active = db.execute(
        select(func.count(User.id), func.count(User.id).filter(User.is_active.is_(True)))
        .join(Role).where(Role.code == "intern")
    ).one()
    return AdminSummary(total_interns=total, active_interns=active, inactive_interns=total-active)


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
