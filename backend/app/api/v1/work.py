"""Role-scoped work sessions, policy and attendance APIs."""
from datetime import date, timedelta
from typing import Literal
from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import select
from app.api.dependencies import AdminUser, InternUser, DBSession
from app.api.v1.interns import find_intern
from app.models import WorkPolicy, WorkSession
from app.schemas.work import Command, Transition, ForceClose, AdminStatusChange, AttendanceCorrection, HoursCorrection, PolicyUpdate, WorkState, AttendanceState
from app.services import work as svc

router = APIRouter(tags=["Work hours & attendance"])


@router.get("/intern/work/current")
def current(intern: InternUser, db: DBSession):
    return svc.current(db, intern)


@router.post("/intern/work/check-in")
def check_in(payload: Command, intern: InternUser, db: DBSession):
    return svc.transition(db, intern, intern.id, "check_in", payload)


@router.post("/intern/work/take-break")
def take_break(payload: Transition, intern: InternUser, db: DBSession):
    return svc.transition(db, intern, intern.id, "take_break", payload)


@router.post("/intern/work/resume")
def resume(payload: Transition, intern: InternUser, db: DBSession):
    return svc.transition(db, intern, intern.id, "resume", payload)


@router.post("/intern/work/check-out")
def check_out(payload: Transition, intern: InternUser, db: DBSession):
    return svc.transition(db, intern, intern.id, "check_out", payload)


def page_rows(rows, page, page_size):
    return dict(total=len(rows), page=page, page_size=page_size, items=rows[(page-1)*page_size:page*page_size])


@router.get("/intern/work/history")
def personal_history(intern: InternUser, db: DBSession, start: date | None = None, end: date | None = None,
                     page: int = Query(1, ge=1, le=100000), page_size: int = Query(20, ge=1, le=100)):
    now = svc.clock()
    end = end or svc.day_of(now)
    start = start or end - timedelta(days=6)
    rows = svc.rows_for(db, [intern], start, end, now, True)
    return {**page_rows(rows, page, page_size), "summary": svc.attendance_summary(rows), "server_time": now}


@router.get("/intern/attendance")
def personal_attendance(intern: InternUser, db: DBSession, month: date | None = None):
    now = svc.clock()
    start, end = svc.month_bounds(month or svc.day_of(now))
    rows = svc.rows_for(db, [intern], start, end, now)
    return dict(month=start, organization_date=svc.day_of(now), items=rows, summary=svc.attendance_summary(rows))


@router.get("/admin/work/summary")
def overview(admin: AdminUser, db: DBSession):
    return svc.admin_summary(db, svc.clock())


@router.get("/admin/work/records")
def admin_records(admin: AdminUser, db: DBSession, start: date | None = None, end: date | None = None,
                  department_id: int | None = Query(None, gt=0), intern_user_id: int | None = Query(None, gt=0),
                  q: str = Query("", max_length=150), status: WorkState | None = None,
                  attendance_status: AttendanceState | None = None, target_met: bool | None = None,
                  attention: bool = False, page: int = Query(1, ge=1, le=100000), page_size: int = Query(20, ge=1, le=100)):
    now = svc.clock()
    end = end or svc.day_of(now)
    start = start or end
    svc.range_days(start, end)
    if attention:
        # Include abandoned sessions even if the attendance date is outside the normal range.
        open_sessions = db.scalars(select(WorkSession).where(WorkSession.check_out.is_(None), WorkSession.cutoff_at <= now))
        rows = []
        for session in open_sessions:
            user = find_intern(db, session.intern_user_id)
            if ((department_id and user.intern_profile.department_id != department_id) or
                (intern_user_id and user.id != intern_user_id) or (q and q.casefold() not in user.full_name.casefold())):
                continue
            day = session.attendance.attendance_date
            rows.extend(svc.rows_for(db, [user], day, day, now))
    else:
        users = svc.admin_users(db, start, end, department_id, intern_user_id, q)
        rows = svc.rows_for(db, users, start, end, now)
    rows = [r for r in rows if (status is None or r["status"] == status)
            and (attendance_status is None or r["attendance_status"] == attendance_status)
            and (target_met is None or r["target_met"] == target_met)]
    return {**page_rows(rows, page, page_size), "summary": svc.attendance_summary(rows), "server_time": now}


@router.get("/admin/work/records/{intern_id}/{day}")
def record_details(intern_id: int, day: date, admin: AdminUser, db: DBSession):
    user = find_intern(db, intern_id)
    rows = svc.rows_for(db, [user], day, day, svc.clock(), True)
    if not rows:
        raise HTTPException(404, "Date is outside the internship.")
    return {**rows[0], "history": svc.audit_history(db, intern_id, day)}


@router.post("/admin/work/{intern_id}/force-close")
def force_close(intern_id: int, payload: ForceClose, admin: AdminUser, db: DBSession):
    return svc.transition(db, admin, intern_id, "force_close", payload, administrative=True)


@router.post("/admin/work/{intern_id}/status")
def change_status(intern_id: int, payload: AdminStatusChange, admin: AdminUser, db: DBSession):
    # Active means starting now or resuming an existing break. Launched and
    # Sign Out both close work but retain distinct audit actions.
    action = {"launched": "force_close", "sign_out": "check_out"}.get(payload.status)
    if payload.status == "active":
        action = "resume" if payload.session_id is not None else "check_in"
    return svc.transition(db, admin, intern_id, action, payload, administrative=True)


@router.put("/admin/attendance")
def mark_attendance(payload: AttendanceCorrection, admin: AdminUser, db: DBSession):
    return svc.correction(db, admin, payload)


@router.put("/admin/work/hours")
def correct_hours(payload: HoursCorrection, admin: AdminUser, db: DBSession):
    return svc.correction(db, admin, payload, hours=True)


@router.get("/admin/work/policy")
def get_policy(admin: AdminUser, db: DBSession):
    now = svc.clock()
    current = svc.policy_for(db, svc.day_of(now))
    return {**svc.policy_public(current), "revision_history": [svc.policy_public(p) for p in
             db.scalars(select(WorkPolicy).order_by(WorkPolicy.id.desc()).limit(20))]}


@router.post("/admin/work/policy")
def change_policy(payload: PolicyUpdate, admin: AdminUser, db: DBSession):
    # Lock the initial policy to serialize simultaneous policy revisions.
    db.scalar(select(WorkPolicy).order_by(WorkPolicy.id).limit(1).with_for_update())
    now = svc.clock()
    policy = WorkPolicy(effective_date=svc.day_of(now), target_minutes=payload.target_minutes,
                        weekday_mask=sum(1 << d for d in payload.working_days), actor_id=admin.id,
                        reason=payload.reason)
    db.add(policy)
    svc.save(db)
    return svc.policy_public(policy)
