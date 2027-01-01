"""Role-scoped assessment calendar and lifecycle, with audited provider operations."""
from datetime import date, timedelta
from typing import Literal
from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import case, func, select
from sqlalchemy.orm import joinedload
from app.api.dependencies import AdminUser, DBSession, InternUser
from app.models import (AssessmentSchedule as Schedule, AssessmentAttempt as Attempt,
                        AssessmentResult as Result, AssessmentHistory as History, Department, InternProfile, Role, User)
from app.schemas.auth import AssessmentPublic
from app.schemas.organization import AdminAssessmentPublic, Page
from app.schemas.assessment import DemoSubmission, ExceptionCommand, RescheduleCommand, DemoTemplateInput, DemoTemplateUpdate
from app.services import assessments as svc, meriton, demo_assessments as bank
from app.services.timeline import organization_today

router = APIRouter(tags=["Assessment management"])
State = Literal["upcoming","due","overdue","in_progress","submitted","evaluation_pending","completed","bypassed","pending","rescheduled"]


def base_query():
    return (select(Schedule).join(InternProfile,InternProfile.id==Schedule.intern_profile_id)
            .join(User,User.id==InternProfile.user_id).join(Role,Role.id==User.role_id)
            .where(Role.code=="intern",Schedule.status!="cancelled"))


def state_expression(today):
    return case((Schedule.status!="scheduled",Schedule.status),
                (Schedule.scheduled_date<today,"overdue"),(Schedule.scheduled_date==today,"due"),else_="upcoming")


def admin_public(row,today):
    p=row.profile
    return dict(**svc.assessment_public(row,today),intern_user_id=p.user_id,intern_name=p.user.full_name,
                department_id=p.department_id,department_name=p.department.name)


def event_snapshot(db,intern_id=None):
    stmt=(select(History.id,History.schedule_id,History.action,History.created_at,History.actor_id)
          .join(Schedule).join(InternProfile)
          .where(History.created_at>=svc.clock()-timedelta(days=2),History.action.in_(
            ["launched","submitted","evaluation_pending","completed","provider_failure","rescheduled","bypassed","reconciled"])))
    if intern_id is not None:
        stmt=stmt.where(InternProfile.user_id==intern_id)
    return [dict(r._mapping) for r in db.execute(stmt.order_by(History.id.desc()).limit(50))]


@router.get("/intern/assessments",response_model=list[AssessmentPublic])
def personal_calendar(intern: InternUser,db:DBSession):
    svc.expire_due(db,intern_id=intern.id)
    today=organization_today()
    return [svc.assessment_public(r,today) for r in db.scalars(base_query().where(InternProfile.user_id==intern.id)
            .options(*svc.load_options()).order_by(Schedule.sequence))]


@router.get("/intern/assessments/dashboard")
def personal_dashboard(intern:InternUser,db:DBSession):
    today=organization_today()
    rows=personal_calendar(intern,db)
    ordered=sorted((r for r in rows if r["status"] not in ("completed","bypassed")),key=lambda r:(
        0 if r["status"] in svc.ONGOING else 1 if r["days_until"]>=0 else 2,r["scheduled_date"],r["sequence"]))
    return dict(organization_date=today,summary=svc.summary(rows),next=ordered[0] if ordered else None,
                events=event_snapshot(db,intern.id),provider_mode=meriton.adapter().mode)


@router.get("/admin/assessments",response_model=Page[AdminAssessmentPublic])
def organization_calendar(admin:AdminUser,db:DBSession,department_id:int|None=None,intern_user_id:int|None=None,
                          q:str=Query("",max_length=150),sequence:int|None=Query(None,gt=0),
                          date_from:date|None=None,date_to:date|None=None,status:State|None=None,
                          evaluation_status:Literal["awaiting","evaluated","not_evaluated"]|None=None,
                          sync_status:Literal["ready","failed"]|None=None,
                          page:int=Query(1,ge=1,le=100000),page_size:int=Query(20,ge=1,le=100)):
    svc.expire_due(db)
    if date_from and date_to and date_to<date_from:
        raise HTTPException(422,"Date range is reversed.")
    today=organization_today()
    stmt=base_query()
    if department_id is not None: stmt=stmt.where(InternProfile.department_id==department_id)
    if intern_user_id is not None: stmt=stmt.where(InternProfile.user_id==intern_user_id)
    if q.strip(): stmt=stmt.where(User.full_name.icontains(q.strip(),autoescape=True))
    if sequence is not None: stmt=stmt.where(Schedule.sequence==sequence)
    if date_from: stmt=stmt.where(Schedule.scheduled_date>=date_from)
    if date_to: stmt=stmt.where(Schedule.scheduled_date<=date_to)
    if status=="pending": stmt=stmt.where(state_expression(today)=="due")
    elif status=="rescheduled": stmt=stmt.where(Schedule.scheduled_date!=Schedule.original_scheduled_date)
    elif status: stmt=stmt.where(state_expression(today)==status)
    if evaluation_status=="awaiting": stmt=stmt.where(Schedule.status.in_(["submitted","evaluation_pending"]))
    if evaluation_status=="evaluated": stmt=stmt.where(Schedule.attempts.any(Attempt.result.has()))
    if evaluation_status=="not_evaluated": stmt=stmt.where(~Schedule.attempts.any(Attempt.result.has()),Schedule.status.not_in(["submitted","evaluation_pending"]))
    if sync_status: stmt=stmt.where(Schedule.attempts.any(Attempt.sync_status==sync_status))
    total=db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows=db.scalars(stmt.options(*svc.load_options()).order_by(Schedule.scheduled_date,Schedule.id).offset((page-1)*page_size).limit(page_size))
    return Page(items=[AdminAssessmentPublic(**admin_public(r,today)) for r in rows],total=total,page=page,page_size=page_size)


@router.get("/admin/assessments/dashboard")
def organization_dashboard(admin:AdminUser,db:DBSession):
    svc.expire_due(db)
    today=organization_today()
    expr=state_expression(today)
    scope=base_query().with_only_columns(Schedule.id).subquery()
    counts=dict(db.execute(select(expr,func.count()).where(Schedule.id.in_(select(scope.c.id))).group_by(expr)).all())
    counts={state:counts.get(state,0) for state in svc.STATES}
    applicable=sum(counts.values())-counts["bypassed"]
    mode=meriton.adapter().mode
    excluded = db.scalar(select(func.count(func.distinct(Attempt.schedule_id))).join(Schedule, Schedule.id==Attempt.schedule_id)
        .where(Attempt.schedule_id.in_(select(scope.c.id)),Schedule.status=="completed",Attempt.provider_mode=="demo",Attempt.status=="completed")) if mode!="demo" else 0
    other_excluded=db.scalar(select(func.count(func.distinct(Attempt.schedule_id))).join(Schedule,Schedule.id==Attempt.schedule_id)
        .where(Attempt.schedule_id.in_(select(scope.c.id)),Schedule.status=="completed",Attempt.provider_mode=="real",Attempt.status=="completed")) if mode=="demo" else 0
    counts["completed"] -= excluded+other_excluded
    evaluated,avg,highest=db.execute(select(func.count(Result.percentage),func.avg(Result.percentage),func.max(Result.percentage))
        .join(Attempt).where(Attempt.schedule_id.in_(select(scope.c.id)),Result.provider_mode==mode)).one()
    failed=db.scalar(select(func.count(func.distinct(Attempt.schedule_id))).where(Attempt.schedule_id.in_(select(scope.c.id)),Attempt.sync_status=="failed"))
    return dict(organization_date=today,provider_mode=mode,events=event_snapshot(db),
                summary=dict(**counts,demo_completions_excluded=excluded,other_provider_completions_excluded=other_excluded,total=sum(counts.values())+excluded+other_excluded,applicable=applicable,
                completion_percentage=round(100*counts["completed"]/applicable,2) if applicable else None,
                evaluated=evaluated,average_percentage=round(float(avg),2) if avg is not None else None,
                highest_percentage=float(highest) if highest is not None else None,score_provider=mode,sync_failed=failed))


def details(db,row,admin=False):
    return {**(admin_public(row,organization_today()) if admin else svc.assessment_public(row,organization_today())),
            "attempts":[svc.attempt_public(a) for a in row.attempts],"history":svc.history_public(db,row)}


@router.get("/admin/assessments/templates")
def templates(admin:AdminUser,db:DBSession,department_id:int|None=None,page:int=Query(1,ge=1),page_size:int=Query(20,ge=1,le=100)):
    return bank.listing(db,department_id,page,page_size)

@router.post("/admin/assessments/templates",status_code=201)
def create_template(payload:DemoTemplateInput,admin:AdminUser,db:DBSession):
    return bank.save_template(db,admin,payload)

@router.put("/admin/assessments/templates/{template_id}")
def update_template(template_id:int,payload:DemoTemplateUpdate,admin:AdminUser,db:DBSession):
    return bank.save_template(db,admin,payload,template_id)

@router.get("/admin/assessments/templates/{template_id}/history")
def template_history(template_id:int,admin:AdminUser,db:DBSession):
    return bank.history(db,template_id)

@router.get("/intern/assessments/{schedule_id}")
def intern_detail(schedule_id:int,intern:InternUser,db:DBSession):
    svc.expire_due(db,intern_id=intern.id,schedule_id=schedule_id)
    return details(db,svc.lookup(db,schedule_id,intern))


@router.get("/admin/assessments/{schedule_id}")
def admin_detail(schedule_id:int,admin:AdminUser,db:DBSession):
    svc.expire_due(db,schedule_id=schedule_id)
    return details(db,svc.lookup(db,schedule_id,admin,True),True)


@router.post("/intern/assessments/{schedule_id}/launch")
def launch(schedule_id:int,intern:InternUser,db:DBSession):
    return svc.launch(db,intern,schedule_id)


@router.post("/intern/assessments/{schedule_id}/demo-save")
def demo_save(schedule_id:int,payload:DemoSubmission,intern:InternUser,db:DBSession):
    return svc.demo_save(db,intern,schedule_id,payload)

@router.post("/intern/assessments/{schedule_id}/demo-submit")
def demo_submit(schedule_id:int,payload:DemoSubmission,intern:InternUser,db:DBSession):
    return svc.demo_submit(db,intern,schedule_id,payload)


@router.post("/intern/assessments/{schedule_id}/sync")
def intern_sync(schedule_id:int,intern:InternUser,db:DBSession):
    return svc.sync(db,intern,schedule_id)


@router.post("/admin/assessments/{schedule_id}/sync")
def admin_sync(schedule_id:int,admin:AdminUser,db:DBSession):
    return svc.sync(db,admin,schedule_id,True)


@router.post("/admin/assessments/{schedule_id}/reschedule")
def reschedule(schedule_id:int,payload:RescheduleCommand,admin:AdminUser,db:DBSession):
    payload.assert_confirmation()
    return svc.exception(db,admin,schedule_id,payload,"reschedule")


@router.post("/admin/assessments/{schedule_id}/bypass")
def bypass(schedule_id:int,payload:ExceptionCommand,admin:AdminUser,db:DBSession):
    payload.assert_confirmation()
    return svc.exception(db,admin,schedule_id,payload,"bypass")
