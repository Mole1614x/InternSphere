"""Private project management endpoints. All identifiers are role/owner scoped."""
from datetime import date, timedelta
from hashlib import sha256
from fastapi.responses import Response
from typing import Literal
from urllib.parse import quote
from fastapi import APIRouter, File as Upload, Form, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import select, func, or_, and_
from sqlalchemy.orm import joinedload
from app.api.dependencies import AdminUser, InternUser, DBSession
from app.models import Project, ProjectAssignment as Assignment, ProjectSubmission as Submission, ProjectHistory as History, InternProfile, User
from app.schemas.project import ProjectCreate, PersonalProjectCreate, ProjectEdit, Allocate, Deadline, Archive, Draft, Submit, Review, Version
from app.services import projects as svc, project_storage as storage
from app.services.timeline import organization_today
from app.models.project import STATES
from app.core.config import get_settings

router=APIRouter(tags=["Project workspace"])
State=Literal["assigned","draft","submitted","under_review","revision_required","approved"]

def page(db,stmt,n,size,sort,render):
    total=db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
    items=db.scalars(stmt.order_by(*sort).offset((n-1)*size).limit(size)).all()
    return dict(items=[render(x) for x in items],total=total,page=n,page_size=size)

@router.get("/admin/projects")
def projects(admin:AdminUser,db:DBSession,q:str=Query("",max_length=180),department_id:int|None=None,
             archived:bool|None=None,page_number:int=Query(1,alias="page",ge=1,le=100000),page_size:int=Query(20,ge=1,le=100)):
    stmt=select(Project).options(joinedload(Project.department))
    if q.strip():stmt=stmt.where(Project.title.icontains(q.strip(),autoescape=True))
    if department_id:stmt=stmt.where(Project.department_id==department_id)
    if archived is not None:stmt=stmt.where(Project.archived_at.is_not(None) if archived else Project.archived_at.is_(None))
    return page(db,stmt,page_number,page_size,(Project.deadline,Project.id),svc.project_public)

def listing(db,owner,q,department_id,project_id,intern_user_id,status,deadline_from,deadline_to,submitted_from,submitted_to,overdue,archived,sort,n,size):
    today=organization_today();stmt=svc.assignment_query()
    if owner is not None:stmt=stmt.where(InternProfile.user_id==owner,Project.available_on<=today)
    if q.strip():stmt=stmt.where(or_(Project.title.icontains(q.strip(),autoescape=True),User.full_name.icontains(q.strip(),autoescape=True)) if owner is None else Project.title.icontains(q.strip(),autoescape=True))
    for col,value in ((Project.department_id,department_id),(Project.id,project_id),(InternProfile.user_id,intern_user_id),(Assignment.status,status)):
        if value is not None:stmt=stmt.where(col==value)
    if deadline_from and deadline_to and deadline_from>deadline_to:svc.fail("Invalid deadline range.",422)
    if submitted_from and submitted_to and submitted_from>submitted_to:svc.fail("Invalid submission date range.",422)
    if deadline_from:stmt=stmt.where(Assignment.deadline>=deadline_from)
    if deadline_to:stmt=stmt.where(Assignment.deadline<=deadline_to)
    # Only current version matches submission date (not historical review versions).
    latest=select(func.max(Submission.number)).where(Submission.assignment_id==Assignment.id).correlate(Assignment).scalar_subquery()
    if submitted_from or submitted_to:
        conditions=[Submission.assignment_id==Assignment.id,Submission.number==latest]
        if submitted_from:conditions.append(func.timezone(get_settings().organization_timezone,Submission.submitted_at)>=submitted_from)
        if submitted_to:conditions.append(func.timezone(get_settings().organization_timezone,Submission.submitted_at)<submitted_to+timedelta(days=1))
        stmt=stmt.where(select(Submission.id).where(*conditions).exists())
    if archived is not None:stmt=stmt.where(Project.archived_at.is_not(None) if archived else Project.archived_at.is_(None))
    late=and_(Project.archived_at.is_(None),Assignment.status!="approved",Assignment.deadline<today)
    if overdue is not None:stmt=stmt.where(late if overdue else ~late)
    count=db.scalar(select(func.count()).select_from(stmt.subquery()))
    orders={"deadline":(Assignment.deadline,Assignment.id),"recent":(Assignment.updated_at.desc(),Assignment.id.desc()),"name":(Project.title,Assignment.id)}
    rows=db.scalars(stmt.options(*svc.assignment_options()).order_by(*orders[sort]).offset((n-1)*size).limit(size)).all()
    ids=[a.id for a in rows]; versions={}
    if ids:
        current_ids=select(func.max(Submission.id)).where(Submission.assignment_id.in_(ids)).group_by(Submission.assignment_id)
        versions={s.assignment_id:s for s in db.scalars(select(Submission).where(Submission.id.in_(current_ids)))}
    items=[]
    for a in rows:
        row=svc.public(a,current=versions.get(a.id))
        if owner is None and row["current"] and row["current"]["status"]=="draft":
            row["current"]={k:row["current"][k] for k in ("id","number","status")}
        items.append(row)
    return dict(items=items,total=count,page=n,page_size=size)

@router.get("/admin/projects/assignments")
def admin_assignments(admin:AdminUser,db:DBSession,q:str=Query("",max_length=180),department_id:int|None=None,project_id:int|None=None,intern_user_id:int|None=None,
                      status:State|None=None,deadline_from:date|None=None,deadline_to:date|None=None,submitted_from:date|None=None,submitted_to:date|None=None,
                      overdue:bool|None=None,archived:bool|None=None,sort:Literal["deadline","recent","name"]="deadline",
                      page:int=Query(1,ge=1,le=100000),page_size:int=Query(20,ge=1,le=100)):
    return listing(db,None,q,department_id,project_id,intern_user_id,status,deadline_from,deadline_to,submitted_from,submitted_to,overdue,archived,sort,page,page_size)

@router.get("/intern/projects")
def intern_projects(intern:InternUser,db:DBSession,q:str=Query("",max_length=180),status:State|None=None,
                    overdue:bool|None=None,archived:bool|None=None,sort:Literal["deadline","recent","name"]="deadline",
                    page:int=Query(1,ge=1,le=100000),page_size:int=Query(20,ge=1,le=100)):
    return listing(db,intern.id,q,None,None,None,status,None,None,None,None,overdue,archived,sort,page,page_size)

def snapshot(db,owner=None):
    today=organization_today()
    filters=[] if owner is None else [InternProfile.user_id==owner,Project.available_on<=today]
    base=svc.assignment_query().where(*filters,Project.archived_at.is_(None))
    grouped=base.with_only_columns(Assignment.status,func.count()).group_by(Assignment.status)
    counts={s:0 for s in STATES};counts.update(dict(db.execute(grouped).all()))
    unresolved=base.where(Assignment.status!="approved")
    overdue=db.scalar(select(func.count()).select_from(unresolved.where(Assignment.deadline<today).subquery()))
    approaching=db.scalar(select(func.count()).select_from(unresolved.where(Assignment.deadline>=today,Assignment.deadline<=today+timedelta(days=2)).subquery()))
    nxt=db.execute(unresolved.with_only_columns(Assignment.id,Project.title,Assignment.deadline,Assignment.status).order_by(Assignment.deadline,Assignment.id).limit(1)).first()
    events=select(History.id,History.action,History.actor_id,History.created_at,History.assignment_id).join(Assignment,History.assignment_id==Assignment.id).join(InternProfile,Assignment.intern_profile_id==InternProfile.id).join(Project,Assignment.project_id==Project.id).where(History.created_at>=svc.now()-timedelta(days=2))
    if owner is not None:events=events.where(InternProfile.user_id==owner,Project.available_on<=today)
    actions=("assigned","requirements_updated","project_archived","deadline_changed","submitted","resubmitted","under_review","feedback","revision_required","approved")
    events=events.where(History.action.in_(actions)).order_by(History.id.desc()).limit(50)
    settings=get_settings()
    return dict(organization_date=today,summary={**counts,"total":sum(counts.values()),"pending_reviews":counts["submitted"]+counts["under_review"],
                "overdue":overdue,"due_soon":approaching,"projects":db.scalar(select(func.count(Project.id)).where(Project.archived_at.is_(None))) if owner is None else sum(counts.values())},
        next=dict(nxt._mapping) if nxt else None,events=[dict(x._mapping) for x in db.execute(events)],
        storage=dict(configured=storage.configured(),max_file_bytes=settings.project_max_file_bytes,max_files=settings.project_max_files,max_total_bytes=settings.project_max_total_bytes,
                     quarantine=storage.access_status()=="quarantined",scanner_configured=storage.scanner_configured()))

@router.get("/admin/projects/dashboard")
def admin_dashboard(admin:AdminUser,db:DBSession):return snapshot(db)

@router.get("/intern/projects/dashboard")
def intern_dashboard(intern:InternUser,db:DBSession):return snapshot(db,intern.id)

@router.post("/admin/projects",status_code=201)
def create(payload:ProjectCreate,admin:AdminUser,db:DBSession):return svc.create(db,admin,payload)

@router.post("/intern/projects",status_code=201)
def create_personal(payload:PersonalProjectCreate,intern:InternUser,db:DBSession):
    return svc.personal_project(db,intern,payload)

@router.get("/admin/projects/{project_id:int}")
def project_detail(project_id:int,admin:AdminUser,db:DBSession):
    p=db.get(Project,project_id)
    if not p:svc.fail("Project not found.",404)
    return {**svc.project_public(p),"personal":svc.is_personal(db,p),"assignment_count":db.scalar(select(func.count(Assignment.id)).where(Assignment.project_id==project_id)),
            "history":[dict(id=h.id,actor_id=h.actor_id,action=h.action,changes=h.changes,created_at=h.created_at)
                for h in db.scalars(select(History).where(History.project_id==project_id,History.assignment_id.is_(None)).order_by(History.id.desc()).limit(100))]}

@router.patch("/admin/projects/{project_id:int}")
def edit(project_id:int,payload:ProjectEdit,admin:AdminUser,db:DBSession):return svc.edit(db,admin,project_id,payload)

@router.post("/admin/projects/{project_id:int}/allocate")
def allocate(project_id:int,payload:Allocate,admin:AdminUser,db:DBSession):return svc.allocate(db,admin,project_id,payload)

@router.post("/admin/projects/{project_id:int}/archive")
def archive(project_id:int,payload:Archive,admin:AdminUser,db:DBSession):return svc.archive(db,admin,project_id,payload)

@router.get("/admin/projects/assignments/{assignment_id}")
def admin_detail(assignment_id:int,admin:AdminUser,db:DBSession):return svc.detail(db,admin,assignment_id,True)

@router.get("/intern/projects/assignments/{assignment_id}")
def intern_detail(assignment_id:int,intern:InternUser,db:DBSession):return svc.detail(db,intern,assignment_id)

@router.post("/admin/projects/assignments/{assignment_id}/deadline")
def extend(assignment_id:int,payload:Deadline,admin:AdminUser,db:DBSession):return svc.deadline(db,admin,assignment_id,payload)

@router.post("/intern/projects/assignments/{assignment_id}/draft")
def draft(assignment_id:int,payload:Draft,intern:InternUser,db:DBSession):return svc.draft(db,intern,assignment_id,payload)

@router.post("/intern/projects/assignments/{assignment_id}/submissions/{submission_id}/files")
def upload(assignment_id:int,submission_id:int,intern:InternUser,db:DBSession,file:UploadFile=Upload(...),version:int=Form(...,gt=0)):
    return svc.upload(db,intern,assignment_id,submission_id,version,file)

@router.delete("/intern/projects/assignments/{assignment_id}/submissions/{submission_id}/files/{file_id}")
def remove(assignment_id:int,submission_id:int,file_id:int,intern:InternUser,db:DBSession,version:int=Query(gt=0)):
    return svc.remove_file(db,intern,assignment_id,submission_id,file_id,version)

@router.post("/intern/projects/assignments/{assignment_id}/submit")
def submit(assignment_id:int,payload:Submit,intern:InternUser,db:DBSession):return svc.submit(db,intern,assignment_id,payload)

@router.post("/admin/projects/assignments/{assignment_id}/review")
def review(assignment_id:int,payload:Review,admin:AdminUser,db:DBSession):return svc.review(db,admin,assignment_id,payload)

def download(db,actor,id,file_id,admin):
    f=svc.authorized_file(db,actor,id,file_id,admin)
    target=storage.provider(f.provider)
    try: stream,close=target.open(f.storage_key)
    except Exception:svc.fail("Attachment storage unavailable.",503)
    def body():
        try:
            if hasattr(stream,"read"):
                while chunk:=stream.read(65536):yield chunk
            else:yield from stream
        finally:close()
    return StreamingResponse(body(),media_type="application/octet-stream",headers={
        "Content-Disposition":"attachment; filename*=UTF-8''"+quote(f.original_name,safe=""),
        "Content-Length":str(f.size_bytes),"X-Content-Type-Options":"nosniff","Cache-Control":"no-store",
        "Content-Security-Policy":"sandbox"})

@router.get("/admin/projects/assignments/{assignment_id}/files/{file_id}")
def admin_file(assignment_id:int,file_id:int,admin:AdminUser,db:DBSession):return download(db,admin,assignment_id,file_id,True)

@router.get("/intern/projects/assignments/{assignment_id}/files/{file_id}")
def intern_file(assignment_id:int,file_id:int,intern:InternUser,db:DBSession):return download(db,intern,assignment_id,file_id,False)


PREVIEW_LIMIT=8*1024*1024
TEXT_PREVIEW_LIMIT=128*1024
PREVIEW_MIME={".pdf":"application/pdf",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".mp4":"video/mp4",".webm":"video/webm"}

def preview_file(db,actor,id,file_id,admin):
    f=svc.authorized_file(db,actor,id,file_id,admin)
    mime="text/plain" if f.extension in storage.TEXT else PREVIEW_MIME.get(f.extension)
    if not mime:svc.fail("Preview unavailable for this format. Use the authorized download.",415)
    if f.size_bytes>PREVIEW_LIMIT:svc.fail("File is too large to preview. Use download.",413)
    target=storage.provider(f.provider)
    try:
        stream,close=target.open(f.storage_key)
        try:
            chunks=iter(lambda:stream.read(65536),b"") if hasattr(stream,"read") else iter(stream)
            raw=bytearray()
            for chunk in chunks:
                if len(raw)+len(chunk)>PREVIEW_LIMIT or len(raw)+len(chunk)>f.size_bytes:
                    raise ValueError("Unexpected object size")
                raw.extend(chunk)
            if len(raw)!=f.size_bytes or sha256(raw).hexdigest()!=f.sha256:
                raise ValueError("Object integrity mismatch")
        finally:close()
    except Exception:svc.fail("Attachment preview unavailable.",503)
    truncated=False
    if mime=="text/plain":
        truncated=len(raw)>TEXT_PREVIEW_LIMIT
        # Never render uploaded code as HTML; replace an incomplete final UTF-8 sequence.
        body=bytes(raw[:TEXT_PREVIEW_LIMIT]).decode("utf-8",errors="replace")
    else:body=bytes(raw)
    return Response(body,media_type=mime,headers={"Content-Disposition":"attachment",
        "X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store",
        "X-Preview-Truncated":"true" if truncated else "false",
        "Content-Security-Policy":"default-src 'none'; sandbox"})

@router.get("/admin/projects/assignments/{assignment_id}/files/{file_id}/preview")
def admin_preview(assignment_id:int,file_id:int,admin:AdminUser,db:DBSession):
    return preview_file(db,admin,assignment_id,file_id,True)

@router.get("/intern/projects/assignments/{assignment_id}/files/{file_id}/preview")
def intern_preview(assignment_id:int,file_id:int,intern:InternUser,db:DBSession):
    return preview_file(db,intern,assignment_id,file_id,False)

@router.post("/admin/projects/assignments/{assignment_id}/files/{file_id}/rescan")
def admin_rescan(assignment_id:int,file_id:int,payload:Version,admin:AdminUser,db:DBSession):
    return svc.rescan(db,admin,assignment_id,file_id,payload)
