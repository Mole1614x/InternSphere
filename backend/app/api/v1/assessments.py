"""Read-only administrative and personal assessment calendars."""
from datetime import date
from typing import Literal
from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import joinedload

from app.api.dependencies import AdminUser, DBSession, InternUser
from app.models import AssessmentSchedule, Department, InternProfile, Role, User
from app.schemas.auth import AssessmentPublic
from app.schemas.organization import AdminAssessmentPublic, Page
from app.services.assessments import assessment_public
from app.services.timeline import organization_today

router = APIRouter(tags=["Assessment calendar"])


@router.get("/intern/assessments", response_model=list[AssessmentPublic])
def personal_calendar(intern: InternUser):
    profile = intern.intern_profile
    if not profile:
        raise HTTPException(404, "Internship profile not configured.")
    today = organization_today()
    return [assessment_public(row, today) for row in profile.assessments]


@router.get("/admin/assessments", response_model=Page[AdminAssessmentPublic])
def organization_calendar(admin: AdminUser, db: DBSession, department_id: int | None = None,
                          intern_user_id: int | None = None, date_from: date | None = None,
                          date_to: date | None = None,
                          status: Literal["upcoming","due","overdue","completed"] | None = None,
                          page: int = Query(1, ge=1, le=100000), page_size: int = Query(20, ge=1, le=100)):
    if date_from and date_to and date_to < date_from:
        raise HTTPException(422, "Date range is reversed.")
    today=organization_today()
    filters=[Role.code == "intern"]
    if department_id is not None:
        filters.append(InternProfile.department_id == department_id)
    if intern_user_id is not None:
        filters.append(InternProfile.user_id == intern_user_id)
    if date_from:
        filters.append(AssessmentSchedule.scheduled_date >= date_from)
    if date_to:
        filters.append(AssessmentSchedule.scheduled_date <= date_to)
    if status == "completed":
        filters.append(AssessmentSchedule.status == "completed")
    elif status:
        filters.append(AssessmentSchedule.status == "scheduled")
        filters.append({"upcoming":AssessmentSchedule.scheduled_date > today,
                        "due":AssessmentSchedule.scheduled_date == today,
                        "overdue":AssessmentSchedule.scheduled_date < today}[status])
    stmt=(select(AssessmentSchedule, User.id, User.full_name, Department.id, Department.name)
          .join(InternProfile, InternProfile.id == AssessmentSchedule.intern_profile_id)
          .join(User, User.id == InternProfile.user_id).join(Role, Role.id == User.role_id)
          .join(Department, Department.id == InternProfile.department_id).where(*filters))
    total=db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows=db.execute(stmt.order_by(AssessmentSchedule.scheduled_date, AssessmentSchedule.id)
                    .offset((page-1)*page_size).limit(page_size))
    return Page(items=[AdminAssessmentPublic(**assessment_public(row,today),
        intern_user_id=uid,intern_name=name,department_id=did,department_name=dname)
        for row,uid,name,did,dname in rows],total=total,page=page,page_size=page_size)
