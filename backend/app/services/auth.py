"""Auth business operations and safe identity serialization."""
from datetime import date

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import create_access_token, dummy_password_hash, hash_password, verify_password
from app.models import Role, User, InternProfile
from app.services.timeline import organization_today, timeline
from app.services.assessments import next_assessment
from app.schemas.auth import AdminCreateRequest, DepartmentPublic, ProfilePublic, TokenResponse, UserPublic


class DuplicateAccountError(RuntimeError):
    """An identity with the same email already exists."""


class AdminRoleMissingError(RuntimeError):
    """The database must have its organization migration applied."""


def normalize_email(email: str) -> str:
    return email.strip().lower()


def calendar_progress(joining_date: date, end_date: date, today: date) -> dict[str, int]:
    computed = timeline(joining_date, end_date, today)
    return {key: computed[key] for key in ("total_days", "current_day", "completed_days", "remaining_days")}


def serialize_profile(profile: InternProfile, *, today: date | None = None) -> ProfilePublic:
    as_of = today or organization_today()
    return ProfilePublic(
        id=profile.id,
        department=DepartmentPublic(id=profile.department.id, code=profile.department.code,
                                    name=profile.department.name),
        duration=profile.duration.label,
        joining_date=profile.joining_date,
        end_date=profile.end_date,
        as_of_date=as_of,
        duration_id=profile.duration_id, custom_duration_days=profile.custom_duration_days,
        next_assessment=next_assessment(profile, as_of),
        overdue_assessment_count=sum(row.status == "scheduled" and row.scheduled_date < as_of for row in profile.assessments),
        organization_timezone=get_settings().organization_timezone,
        **timeline(profile.joining_date, profile.end_date, as_of),
    )


def serialize_user(user: User) -> UserPublic:
    return UserPublic(
        id=user.id, email=user.email, full_name=user.full_name,
        role=user.role.code, is_active=user.is_active,
        must_change_password=user.must_change_password,
        intern_profile=serialize_profile(user.intern_profile) if user.intern_profile else None,
    )


def authenticate(db: Session, email: str, password: str) -> User | None:
    user = db.scalar(select(User).where(User.email == normalize_email(email)))
    stored_hash = user.password_hash if user else dummy_password_hash()
    valid = verify_password(password, stored_hash)
    # Wrong password, unknown user and disabled user all return the same result.
    if not user or not valid or not user.is_active or user.role.code not in ("admin", "intern"):
        return None
    return user


def token_response(user: User, settings: Settings) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(user.id, user.auth_version, settings),
        expires_in=settings.jwt_access_token_minutes * 60,
        user=serialize_user(user),
    )


def lock_current_user(db: Session, authorized_user: User) -> User | None:
    """Recheck revocation and account status after obtaining a PostgreSQL row lock."""
    expected_version = authorized_user.auth_version
    user = db.scalar(select(User).where(User.id == authorized_user.id)
                     .with_for_update(of=User).execution_options(populate_existing=True))
    return user if user and user.is_active and user.auth_version == expected_version else None


def revoke_sessions(user: User) -> None:
    """Caller must hold a row lock. Also use this on account deactivation/role changes."""
    user.auth_version += 1


def set_password(user: User, new_password: str, *, temporary: bool) -> None:
    """Caller must hold a row lock (or own an uncommitted new record)."""
    user.password_hash = hash_password(new_password)
    user.must_change_password = temporary
    revoke_sessions(user)


def create_admin(db: Session, request: AdminCreateRequest) -> User:
    email = normalize_email(request.email)
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise DuplicateAccountError("Email is already registered.")
    role = db.scalar(select(Role).where(Role.code == "admin"))
    if role is None:
        raise AdminRoleMissingError("Apply the database migrations first.")
    user = User(
        email=email, full_name=request.full_name.strip(), role=role,
        password_hash=hash_password(request.password.get_secret_value()),
        is_active=True, must_change_password=False,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateAccountError("Account could not be created; check for duplicate email.") from exc
    return user
