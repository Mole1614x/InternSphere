"""Role-scoped analytics and report exports share one service and filters."""
from datetime import date
from typing import Annotated, Literal
from collections import defaultdict, deque
from threading import Lock
from time import monotonic
from fastapi import APIRouter, Depends, HTTPException, Query
from app.api.dependencies import AdminUser, InternUser, DBSession
from app.services import analytics as svc, reports, work
router=APIRouter(tags=["Analytics & reporting"])
class Filters:
    def __init__(self,start:date|None=None,end:date|None=None,period:Literal["day","week","month"]="week",
        internship_status:Literal["ongoing","completed","upcoming","inactive"]|None=None,
        duration_id:Annotated[int|None,Query(gt=0)]=None,
        task_status:Literal["not_started","in_progress","pending","blocked","completed"]|None=None,
        assessment_status:Literal["upcoming","due","overdue","in_progress","submitted","evaluation_pending","completed","bypassed","pending","rescheduled"]|None=None,
        project_status:Literal["assigned","draft","submitted","under_review","revision_required","approved"]|None=None,
        attendance_status:Literal["present","absent","on_leave","non_working","unmarked","future"]|None=None):
        self.values=dict(start=start,end=end,period=period,internship_status=internship_status,duration_id=duration_id,task_status=task_status,
                         assessment_status=assessment_status,project_status=project_status,attendance_status=attendance_status)
Filter=Annotated[Filters,Depends()]
Id=Annotated[int|None,Query(gt=0)]
Report=Literal["attendance","work","tasks","assessments","projects","intern","department","completion"]
Format=Literal["csv","xlsx","pdf"]
RecordKind=Literal["attendance","tasks","assessments","projects"]
PageSize=Annotated[int|None,Query(ge=1,le=100)]
PageNumber=Annotated[int,Query(ge=1,le=30000)]


@router.get("/intern/analytics")
def intern_analytics(intern:InternUser,db:DBSession,filters:Filter,record_page_size:PageSize=None,
                     record_kind:RecordKind|None=None,record_page:PageNumber=1):
    return svc.collect(db,owner=intern.id,record_page_size=record_page_size,record_kind=record_kind,
                       record_page=record_page,**filters.values)

@router.get("/admin/analytics")
def admin_analytics(admin:AdminUser,db:DBSession,filters:Filter,department_id:Id=None,intern_user_id:Id=None,
                    record_page_size:PageSize=None,record_kind:RecordKind|None=None,record_page:PageNumber=1):
    return svc.collect(db,department_id=department_id,intern_id=intern_user_id,record_page_size=record_page_size,
                       record_kind=record_kind,record_page=record_page,**filters.values)

@router.get("/intern/analytics/attendance/{day}")
def attendance_detail(day:date,intern:InternUser,db:DBSession):
    users=svc.population(db,owner=intern.id)
    rows=svc.attendance_rows(db,users,day,day,work.clock(),detail=True)
    if not rows:raise HTTPException(404,"Date outside internship.")
    return rows[0]

@router.get("/admin/analytics/attendance/{intern_id}/{day}")
def admin_attendance(day:date,intern_id:int,admin:AdminUser,db:DBSession):
    rows=svc.attendance_rows(db,svc.population(db,intern_id=intern_id),day,day,work.clock(),detail=True)
    if not rows:raise HTTPException(404,"Date outside internship.")
    return rows[0]

_lock=Lock()
_recent=defaultdict(deque)
def export_limit(user):
    now=monotonic()
    with _lock:
        for k in list(_recent):
            while _recent[k] and now-_recent[k][0]>=60:_recent[k].popleft()
            if not _recent[k]:del _recent[k]
        q=_recent[user.id]
        if len(q)>=6:raise HTTPException(429,"Please wait before generating another report.")
        q.append(now)

@router.get("/intern/analytics/report")
def intern_report(intern:InternUser,db:DBSession,filters:Filter,kind:Report="intern",format:Format="csv"):
    if kind=="department":raise HTTPException(403,"Administrator access required.")
    export_limit(intern)
    return reports.generate(svc.collect(db,owner=intern.id,**filters.values),kind,format)

@router.get("/admin/analytics/report")
def admin_report(admin:AdminUser,db:DBSession,filters:Filter,kind:Report="department",format:Format="csv",
                 department_id:Id=None,intern_user_id:Id=None):
    export_limit(admin)
    return reports.generate(svc.collect(db,department_id=department_id,intern_id=intern_user_id,**filters.values),kind,format)
