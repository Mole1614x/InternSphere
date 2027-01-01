"""Bounded, role-scoped current-state historical cohorts. No scores are inferred."""
from collections import defaultdict
from datetime import date, timedelta
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload
from app.models import (User, InternProfile, Department, Attendance, WorkPolicy, TaskAssignment,
                        AssessmentSchedule, AssessmentAttempt, AssessmentHistory, ProjectAssignment, Project)
from app.services import work, meriton, timeline

MAX_DAYS = 92
MAX_INTERNS = 300
MAX_ROWS = 30000

def ratio(n, d):
    return round(100*n/d, 2) if d else None

def bounds(start, end, today):
    end = end or today
    start = start or end.replace(day=1)
    if start > end or (end-start).days >= MAX_DAYS or end > today + timedelta(days=MAX_DAYS):
        raise HTTPException(422, "Select up to 92 days, ending no more than 92 days ahead.")
    return start, end

def bounded(db, stmt, maximum=MAX_ROWS):
    rows = list(db.scalars(stmt.limit(maximum+1)))
    if len(rows)>maximum:
        raise HTTPException(422, "Too many records; narrow the reporting period or scope.")
    return rows

def population(db, owner=None, department_id=None, intern_id=None, internship_status=None, today=None, duration_id=None):
    stmt = select(User).join(User.intern_profile).options(joinedload(User.intern_profile).joinedload(InternProfile.department))
    if owner is not None:
        stmt=stmt.where(User.id==owner)
    if department_id:
        stmt=stmt.where(InternProfile.department_id==department_id)
    if intern_id:
        stmt=stmt.where(User.id==intern_id)
    if duration_id:
        stmt=stmt.where(InternProfile.duration_id==duration_id)
    if internship_status=="ongoing":
        stmt=stmt.where(InternProfile.joining_date<=today, InternProfile.end_date>=today)
    elif internship_status=="completed":
        stmt=stmt.where(InternProfile.end_date<today)
    elif internship_status=="upcoming":
        stmt=stmt.where(InternProfile.joining_date>today)
    elif internship_status=="inactive":
        stmt=stmt.where(User.is_active.is_(False))
    return bounded(db,stmt.order_by(User.id),MAX_INTERNS)

def attendance_rows(db, users, start, end, now, detail=False):
    today=work.day_of(now)
    days=[start+timedelta(days=i) for i in range((end-start).days+1)]
    policies=list(db.scalars(select(WorkPolicy).where(WorkPolicy.effective_date<=end)
                            .order_by(WorkPolicy.effective_date.desc(),WorkPolicy.id.desc())))
    per_day={day:next((p for p in policies if p.effective_date<=day),None) for day in days}
    ids=[u.id for u in users]
    records={(r.intern_user_id,r.attendance_date):r for r in bounded(db,work.record_query().where(
        Attendance.intern_user_id.in_(ids), Attendance.attendance_date.between(start,end)))}
    result=[]
    for u in users:
        profile=u.intern_profile
        for day in days:
            if not work.eligible(profile,day):
                continue
            rec=records.get((u.id,day))
            policy=per_day[day]
            if not policy:
                continue
            row=work.daily(rec,profile,day,policy,now,u.is_active,detail)
            # Explicit records only. Leave/non-working and future dates never count against attendance.
            if day>today: row["attendance_status"]="future"
            elif rec is None and row["working_day"]: row["attendance_status"]="unmarked"
            row.update(intern_user_id=u.id, intern_name=u.full_name,department_id=profile.department_id,
                       department_name=profile.department.name)
            result.append(row)
    return result

def attendance_metrics(rows):
    historical=[r for r in rows if r["attendance_status"]!="future"]
    counts={k:sum(r["attendance_status"]==k for r in rows) for k in
            ("present","absent","on_leave","non_working","unmarked","future")}
    applicable=[r for r in historical if r["working_day"] and r["attendance_status"] not in ("on_leave","non_working")]
    resolved=[r for r in applicable if r["attendance_status"] in ("present","absent")]
    denominator=len(applicable)
    # Unknown attendance is not absence. A rate is unavailable until applicable historical days are resolved.
    missing=sum(r["attendance_status"]=="unmarked" for r in applicable)
    productive=sum(r["productive_seconds"] for r in historical)
    recorded=[r for r in historical if r["id"] is not None]
    target=sum(r["target_seconds"] for r in applicable)
    return dict(**counts,applicable=denominator,resolved=len(resolved),
                attendance_percentage=ratio(sum(r["attendance_status"]=="present" for r in resolved),denominator) if len(resolved)==denominator else None,
                resolved_attendance_percentage=ratio(sum(r["attendance_status"]=="present" for r in resolved),len(resolved)),
                attendance_coverage=ratio(len(resolved),denominator), missing=missing,
                productive_seconds=productive,break_seconds=sum(r["break_seconds"] for r in historical),
                target_seconds=target, target_percentage=ratio(productive,target),
                expected_working_days=sum(r["working_day"] and r["attendance_status"]!="non_working" for r in historical),
                recorded_attendance_days=len(recorded),
                average_scheduled_day_seconds=round(sum(r["productive_seconds"] for r in applicable)/denominator,2) if denominator else None,
                average_recorded_day_seconds=round(sum(r["productive_seconds"] for r in recorded)/len(recorded),2) if recorded else None,
                average_daily_seconds=round(productive/len(recorded),2) if recorded else None,
                targets_met=sum(r["target_met"] for r in applicable),
                attention=sum(r["requires_attention"] for r in historical))

def task_metrics(rows):
    total=len(rows); completed=sum(r["status"]=="completed" for r in rows)
    return dict(total=total,completed=completed,pending=total-completed,pending_status=sum(r["status"]=="pending" for r in rows),
        in_progress=sum(r["status"]=="in_progress" for r in rows),blocked=sum(r["status"]=="blocked" for r in rows),
        overdue=sum(r["overdue"] for r in rows),completion_percentage=ratio(completed,total))

def assessment_metrics(rows):
    applicable=[r for r in rows if r["status"]!="bypassed"]
    completed=[r for r in applicable if r["status"]=="completed"]
    scores=[r["score"] for r in completed if r["score"] is not None]
    return dict(total=len(rows),applicable=len(applicable),completed=len(completed),
        bypassed=len(rows)-len(applicable),upcoming=sum(r["status"] in ("scheduled","upcoming","due") for r in rows),
        overdue=sum(r["status"]=="overdue" for r in rows),
        evaluation_pending=sum(r["status"] in ("submitted","evaluation_pending") for r in rows),
        provider_failures=sum(r["provider_failed"] for r in rows),
        demo_excluded=sum(r["demo_excluded"] for r in rows),other_provider_excluded=sum(r.get("other_provider_excluded",False) for r in rows),completion_percentage=ratio(len(completed),len(applicable)),
        evaluated=len(scores),average_percentage=round(sum(scores)/len(scores),2) if scores else None,
        highest_percentage=max(scores) if scores else None)

def project_metrics(rows):
    approved=sum(r["status"]=="approved" for r in rows)
    return dict(total=len(rows),approved=approved,submitted=sum(r["submitted_versions"]>0 for r in rows),
        awaiting_review=sum(r["status"] in ("submitted","under_review") for r in rows),
        revision_required=sum(r["status"]=="revision_required" for r in rows),
        overdue=sum(r["overdue"] for r in rows),completion_percentage=ratio(approved,len(rows)))

def summaries(attendance,tasks,assessments,projects,eligible_interns=None):
    metrics=attendance_metrics(attendance)
    if eligible_interns is not None:
        metrics["eligible_interns"]=eligible_interns
        metrics["average_per_intern_seconds"]=round(metrics["productive_seconds"]/eligible_interns,2) if eligible_interns else None
    return dict(attendance=metrics,tasks=task_metrics(tasks),
                assessments=assessment_metrics(assessments),projects=project_metrics(projects))

def collect(db, *, owner=None, department_id=None, intern_id=None, start=None, end=None,
            period="week", internship_status=None, duration_id=None, task_status=None, assessment_status=None,
            project_status=None, attendance_status=None, now=None, record_page_size=None,
            record_kind=None, record_page=1):
    if record_kind and record_page_size is None:
        raise HTTPException(422, "A record page size is required.")
    def wants(kind):
        return record_kind is None or record_kind==kind
    now=now or work.clock(); today=work.day_of(now)
    start,end=bounds(start,end,today)
    users=population(db,owner,department_id,intern_id,internship_status,today,duration_id)
    uid={u.id:u for u in users}; pid={u.intern_profile.id:u for u in users}
    profiles=[dict(id=u.id,name=u.full_name,department_id=u.intern_profile.department_id,
                   department=u.intern_profile.department.name,active=u.is_active,
                   joining_date=u.intern_profile.joining_date,end_date=u.intern_profile.end_date,
                   **timeline.timeline(u.intern_profile.joining_date,u.intern_profile.end_date,today)) for u in users]
    att=attendance_rows(db,users,start,end,now) if wants("attendance") else []
    if attendance_status: att=[r for r in att if r["attendance_status"]==attendance_status]
    tasks=[]
    task_stmt=select(TaskAssignment).where(TaskAssignment.intern_user_id.in_(uid),
            TaskAssignment.scheduled_date.between(start,end),TaskAssignment.status!="cancelled").order_by(TaskAssignment.id)
    for t in bounded(db,task_stmt) if wants("tasks") else []:
        u=uid[t.intern_user_id]; p=u.intern_profile
        if not p.joining_date<=t.scheduled_date<=p.end_date: continue
        row=dict(id=t.id,intern_user_id=u.id,intern_name=u.full_name,department_id=p.department_id,
                 title=t.title,date=t.scheduled_date,deadline=t.due_date,status=t.status,
                 completed_at=t.completed_at,overdue=t.due_date<today and t.status!="completed")
        if not task_status or row["status"]==task_status: tasks.append(row)
    from app.services.assessments import expire_due
    if wants("assessments"):expire_due(db,intern_id=owner)
    assessments=[]; demo=meriton.adapter().mode=="demo"
    stmt=select(AssessmentSchedule).options(selectinload(AssessmentSchedule.attempts).joinedload(AssessmentAttempt.result)).where(
        AssessmentSchedule.intern_profile_id.in_(pid),AssessmentSchedule.scheduled_date.between(start,end),
        AssessmentSchedule.status!="cancelled").order_by(AssessmentSchedule.id)
    rescheduled_ids=set(db.scalars(select(AssessmentHistory.schedule_id).where(
        AssessmentHistory.action=="rescheduled",
        AssessmentHistory.schedule_id.in_(stmt.with_only_columns(AssessmentSchedule.id).order_by(None))
    ))) if wants("assessments") else set()
    for a in bounded(db,stmt) if wants("assessments") else []:
        u=pid[a.intern_profile_id]; p=u.intern_profile
        if not p.joining_date<=a.scheduled_date<=p.end_date: continue
        attempt=a.attempts[-1] if a.attempts else None
        result=attempt.result if attempt else None
        excluded=bool(attempt and attempt.provider_mode==("real" if demo else "demo") and a.status!="bypassed")
        state=a.status
        if excluded:
            state="scheduled"  # fictional execution never satisfies an operational obligation
        if state=="scheduled": state="overdue" if a.scheduled_date<today else "due" if a.scheduled_date==today else "upcoming"
        score=float(result.percentage) if result and result.percentage is not None and not excluded and result.provider_mode==("demo" if demo else "real") else None
        row=dict(id=a.id,title=f"Assessment {a.sequence}",rescheduled=a.id in rescheduled_ids,intern_user_id=u.id,intern_name=u.full_name,
                 department_id=p.department_id,date=a.scheduled_date,status=state,score=score,
                 provider=attempt.provider_mode if attempt else None,demo_excluded=bool(excluded and attempt.provider_mode=="demo"),other_provider_excluded=bool(excluded and attempt.provider_mode=="real"),
                 provider_failed=bool(attempt and attempt.sync_status=="failed" and not excluded))
        if (not assessment_status or row["status"]==assessment_status or
            (assessment_status=="pending" and state=="due") or
            (assessment_status=="rescheduled" and row["rescheduled"])): assessments.append(row)
    projects=[]
    stmt=select(ProjectAssignment).join(ProjectAssignment.project).options(joinedload(ProjectAssignment.project),
        selectinload(ProjectAssignment.submissions)).where(ProjectAssignment.intern_profile_id.in_(pid),
        ProjectAssignment.deadline.between(start,end),Project.archived_at.is_(None)).order_by(ProjectAssignment.id)
    for a in bounded(db,stmt) if wants("projects") else []:
        u=pid[a.intern_profile_id]; p=u.intern_profile
        if not p.joining_date<=a.deadline<=p.end_date: continue
        row=dict(id=a.id,title=a.project.title,intern_user_id=u.id,intern_name=u.full_name,department_id=p.department_id,
                 date=a.deadline,status=a.status,assigned_on=a.assigned_on,completed_at=a.completed_at,
                 submitted_versions=sum(s.submitted_at is not None for s in a.submissions),
                 overdue=a.deadline<today and a.status!="approved")
        if not project_status or row["status"]==project_status: projects.append(row)
    records=dict(attendance=att,tasks=tasks,assessments=assessments,projects=projects)
    if record_kind:
        rows=records[record_kind]
        offset=(record_page-1)*record_page_size
        return dict(items=rows[offset:offset+record_page_size],total=len(rows),page=record_page,page_size=record_page_size)
    record_totals={key:len(rows) for key,rows in records.items()}
    if record_page_size:
        records={key:rows[:record_page_size] for key,rows in records.items()}
    def bucket(d):
        return d if period=="day" else d-timedelta(days=d.weekday()) if period=="week" else d.replace(day=1)
    groups=defaultdict(lambda:[[],[],[],[]])
    for i,rows in enumerate((att,tasks,assessments,projects)):
        for row in rows: groups[bucket(row["attendance_date"] if i==0 else row["date"])][i].append(row)
    trends=[dict(date=d,**summaries(*rows)) for d,rows in sorted(groups.items())]
    dept_groups=defaultdict(lambda:[[],[],[],[]])
    for i,rows in enumerate((att,tasks,assessments,projects)):
        for row in rows: dept_groups[row["department_id"]][i].append(row)
    dept_profiles=defaultdict(list)
    for p in profiles: dept_profiles[p["department_id"]].append(p)
    def eligible(ps):
        return sum(p["joining_date"]<=end and p["end_date"]>=start for p in ps)
    departments=[dict(id=d,name=ps[0]["department"],total=len(ps),
                      active_accounts=sum(p["active"] for p in ps),inactive_accounts=sum(not p["active"] for p in ps),
                      active=sum(p["active"] and p["internship_status"]=="ongoing" for p in ps),
                      **summaries(*dept_groups[d],eligible_interns=eligible(ps))) for d,ps in sorted(dept_profiles.items())]
    return dict(start=start,end=end,period=period,organization_date=today,timezone=work.get_settings().organization_timezone,
                score_provider="demo" if demo else "real (when evaluated)",
                profiles=profiles,organization=dict(total=len(profiles),active=sum(p["active"] and p["internship_status"]=="ongoing" for p in profiles),
                    active_accounts=sum(p["active"] for p in profiles),inactive=sum(not p["active"] for p in profiles),completed=sum(p["internship_status"]=="completed" for p in profiles),
                    approaching_completion=sum(p["active"] and 0<=(p["end_date"]-today).days<=7 for p in profiles)),
                summary=summaries(att,tasks,assessments,projects,eligible_interns=eligible(profiles)),departments=departments,trends=trends,
                records=records,record_totals=record_totals)
