"""Server-authoritative project workflows. All mutations serialize on the project row."""
from datetime import datetime, timedelta, timezone
import logging
from hashlib import sha256
from tempfile import SpooledTemporaryFile
from collections import OrderedDict, deque
from threading import Lock
from time import monotonic
from sqlalchemy import select, func, and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload, selectinload
from fastapi import HTTPException
from app.models import (Department, User, InternProfile, Project, ProjectAssignment as Assignment,
    ProjectSubmission as Submission, ProjectFile as File, ProjectReview as Review,
    ProjectHistory as History, ProjectStorageCleanup as Cleanup)
from app.models.project import STATES
from app.core.config import get_settings
from app.db.connection import get_session_factory
from app.services.timeline import organization_today
from app.services import project_storage as storage

log = logging.getLogger(__name__)
OPEN = tuple(x for x in STATES if x != "approved")
# A bounded per-process limit also covers rejected uploads; the durable audit limit
# additionally applies across workers to successful uploads.
_upload_attempts = OrderedDict()
_upload_guard = Lock()

def limit_attempts(actor_id, maximum):
    time = monotonic()
    with _upload_guard:
        queue = _upload_attempts.setdefault(actor_id, deque())
        _upload_attempts.move_to_end(actor_id)
        while queue and queue[0] <= time - 3600: queue.popleft()
        if len(queue) >= maximum: fail("Upload rate limit reached. Retry later.",429)
        queue.append(time)
        while len(_upload_attempts) > 10000: _upload_attempts.popitem(last=False)


def fail(message, status=409):
    raise HTTPException(status, message)

def now():
    return datetime.now(timezone.utc)

def save(db):
    try: db.commit(); db.expire_all()
    except IntegrityError:
        db.rollback()
        fail("Conflicting project changes. Refresh and try again.")

def audit(db, actor, project, action, assignment=None, submission=None, **changes):
    db.add(History(project_id=project.id, assignment_id=assignment.id if assignment else None,
                   submission_id=submission.id if submission else None, actor_id=actor.id,
                   action=action, changes=changes))

def require_version(row, payload):
    if row.version != payload.version: fail("This record changed. Refresh and retry.")

def lock_project(db, id):
    p = db.scalar(select(Project).where(Project.id == id).with_for_update().execution_options(populate_existing=True))
    if p is None: fail("Project not found.",404)
    return p

def project_open(p):
    if p.archived_at: fail("Archived projects are read-only.")

def project_public(p):
    return {**{k:getattr(p,k) for k in ("id","title","description","objectives","instructions","deliverables",
        "department_id","available_on","original_deadline","deadline","archived_at","version","created_at","updated_at")},
        "department_name":p.department.name,"status":"archived" if p.archived_at else "active"}

def create(db, actor, payload):
    d = db.get(Department,payload.department_id)
    if not d or not d.is_active: fail("Select an active department.",422)
    if payload.available_on < organization_today() or payload.deadline < payload.available_on:
        fail("Project dates must be today or later; deadline cannot precede availability.",422)
    p = Project(**payload.model_dump(),original_deadline=payload.deadline,created_by_id=actor.id)
    db.add(p); db.flush(); audit(db,actor,p,"created")
    save(db); return project_public(p)

def personal_project(db, actor, payload):
    # Lock the same account as other intern mutations; derive ownership and
    # department from the authenticated profile, never the submitted body.
    expected = actor.auth_version
    user = db.scalar(select(User).where(User.id == actor.id).with_for_update().execution_options(populate_existing=True))
    if not user or not user.is_active or user.must_change_password or user.auth_version != expected:
        fail("Intern account unavailable.", 403)
    profile = user.intern_profile
    today = organization_today()
    if not profile or not profile.joining_date <= today <= profile.end_date or not today <= payload.deadline <= profile.end_date:
        fail("Choose a deadline within your active internship.", 422)
    department = db.get(Department, profile.department_id)
    if not department or not department.is_active:
        fail("Your department is unavailable for new projects.", 422)
    count = db.scalar(select(func.count(Project.id)).where(Project.created_by_id == actor.id, Project.archived_at.is_(None)))
    if count >= 20:
        fail("Personal project limit reached; ask an administrator to archive finished projects.", 429)
    if db.scalar(select(Project.id).where(Project.created_by_id == actor.id, Project.archived_at.is_(None),
                                           func.lower(Project.title) == payload.title.lower())):
        fail("A personal project with this title already exists.")
    p = Project(title=payload.title, description=payload.description, objectives=payload.description,
                instructions="Submit the individual contribution for administrative review.",
                deliverables="Project files or a repository link", department_id=profile.department_id,
                available_on=today, deadline=payload.deadline, original_deadline=payload.deadline,
                created_by_id=actor.id)
    db.add(p); db.flush(); audit(db, actor, p, "created", personal=True)
    a = Assignment(project_id=p.id, intern_profile_id=profile.id, assigned_by_id=actor.id,
                   assigned_on=today, deadline=payload.deadline, original_deadline=payload.deadline)
    db.add(a); db.flush(); audit(db, actor, p, "assigned", a, personal=True)
    aid = a.id
    save(db)
    return detail(db, actor, aid)


def is_personal(db, project):
    creator = db.get(User, project.created_by_id)
    return bool(creator and creator.role.code == "intern")


def edit(db,actor,id,payload):
    p=lock_project(db,id); project_open(p); require_version(p,payload)
    changes={}
    for key in ("title","description","objectives","instructions","deliverables"):
        value=getattr(payload,key)
        if value is not None and value!=getattr(p,key):
            changes[key]={"previous":getattr(p,key),"revised":value}; setattr(p,key,value)
    if payload.deadline and payload.deadline!=p.deadline:
        if not payload.confirm or not payload.reason or payload.deadline<p.deadline or payload.deadline<organization_today():
            fail("Deadline extensions require confirmation, reason and a non-past later date.",422)
        assignments=db.scalars(select(Assignment).where(Assignment.project_id==p.id,Assignment.status!="approved")).all()
        for a in assignments:
            if a.deadline < payload.deadline:
                if payload.deadline>a.profile.end_date: fail("Extend the affected internship before extending its project deadline.",422)
                old=a.deadline; a.deadline=payload.deadline; a.version+=1
                audit(db,actor,p,"deadline_changed",a,previous=str(old),revised=str(a.deadline),reason=payload.reason)
        changes["deadline"]={"previous":str(p.deadline),"revised":str(payload.deadline),"reason":payload.reason}
        p.deadline=payload.deadline
    if changes:
        p.version+=1; audit(db,actor,p,"edited",**changes)
        # Send individual notifications without exposing other interns' information.
        for a in db.scalars(select(Assignment).where(Assignment.project_id==p.id,Assignment.status!="approved")):
            audit(db,actor,p,"requirements_updated",a)
    save(db); return project_public(p)

def allocate(db,actor,id,payload):
    p=lock_project(db,id); project_open(p); require_version(p,payload)
    if is_personal(db,p): fail("Personal projects cannot be allocated to other interns.",422)
    today=organization_today()
    if p.deadline<today: fail("Extend the expired project deadline before allocation.",422)
    if payload.all_department and (not payload.confirm or payload.intern_user_ids): fail("Confirm department-wide allocation.",422)
    if not payload.all_department and (not payload.intern_user_ids or len(set(payload.intern_user_ids))!=len(payload.intern_user_ids)):
        fail("Choose distinct eligible interns.",422)
    stmt=select(InternProfile).join(User).where(InternProfile.department_id==p.department_id,User.is_active,
        InternProfile.end_date>=p.deadline,InternProfile.joining_date<=p.deadline,InternProfile.end_date>=today)
    if not payload.all_department: stmt=stmt.where(InternProfile.user_id.in_(payload.intern_user_ids))
    profiles=db.scalars(stmt.order_by(InternProfile.id).limit(1001)).all()
    if len(profiles)>1000: fail("Allocate in smaller batches.",422)
    if not payload.all_department and len(profiles)!=len(payload.intern_user_ids):
        fail("One or more interns are not eligible for the selected department and deadline.",422)
    existing=set(db.scalars(select(Assignment.intern_profile_id).where(Assignment.project_id==p.id)))
    added=0
    for profile in profiles:
        if profile.id in existing: continue
        a=Assignment(project_id=p.id,intern_profile_id=profile.id,assigned_by_id=actor.id,
            assigned_on=today,deadline=p.deadline,original_deadline=p.deadline)
        db.add(a);db.flush();audit(db,actor,p,"assigned",a);added+=1
    if added:p.version+=1
    save(db)
    return {"added":added,"already_assigned":len(profiles)-added,"project":project_public(p)}

def archive(db,actor,id,payload):
    p=lock_project(db,id);project_open(p);require_version(p,payload)
    p.archived_at=now();p.version+=1;audit(db,actor,p,"archived",reason=payload.reason)
    for a in db.scalars(select(Assignment).where(Assignment.project_id==p.id)):
        audit(db,actor,p,"project_archived",a)
    save(db);return project_public(p)

def assignment_query():
    return select(Assignment).join(Project).join(InternProfile).join(User)

def assignment_options():
    return (joinedload(Assignment.project).joinedload(Project.department),
            joinedload(Assignment.profile).joinedload(InternProfile.user))

def detail_options():
    return (*assignment_options(),selectinload(Assignment.submissions).selectinload(Submission.files),
            selectinload(Assignment.submissions).selectinload(Submission.reviews).joinedload(Review.reviewer))

def load(db,actor,id,admin=False,lock=False):
    stmt=assignment_query().where(Assignment.id==id)
    if not admin: stmt=stmt.where(InternProfile.user_id==actor.id,Project.available_on<=organization_today())
    if lock:
        if not admin:
            expected=actor.auth_version
            u=db.scalar(select(User).where(User.id==actor.id).with_for_update().execution_options(populate_existing=True))
            if not u or not u.is_active or u.must_change_password or u.auth_version!=expected: fail("Intern account unavailable.",403)
        pid=db.scalar(stmt.with_only_columns(Assignment.project_id))
        if pid is None: fail("Assignment not found.",404)
        lock_project(db,pid)
        stmt=stmt.with_for_update(of=Assignment).execution_options(populate_existing=True)
    a=db.scalar(stmt.options(*detail_options()))
    if not a: fail("Assignment not found.",404)
    if lock: project_open(a.project)
    return a

def file_public(f):
    return {**{k:getattr(f,k) for k in ("id","original_name","extension","content_type","size_bytes","sha256","validation_status","scan_engine","scanned_at","uploaded_at")},
            "downloadable":storage.downloadable(f)}

def review_public(r):
    return {**{k:getattr(r,k) for k in ("id","reviewer_id","decision","feedback","created_at","approved_at")},
            "reviewer_name":r.reviewer.full_name}

def submission_public(s,detail=False):
    if not s:return None
    out={k:getattr(s,k) for k in ("id","number","status","description","note","repository_url","submitted_at","updated_at")}
    if detail:out.update(files=[file_public(f) for f in s.files],reviews=[review_public(r) for r in s.reviews],requirements_snapshot=s.requirements_snapshot)
    return out

def public(a,detail=False,current=None):
    if detail: current=a.submissions[-1] if a.submissions else None
    result={**{k:getattr(a,k) for k in ("id","project_id","status","deadline","original_deadline","assigned_on","updated_at","completed_at","version")},
        "project":project_public(a.project),"intern_user_id":a.profile.user_id,"intern_name":a.profile.user.full_name,
        "overdue":not a.project.archived_at and a.status!="approved" and a.deadline<organization_today(),
        "current":submission_public(current,detail)}
    if detail:result["submissions"]=[submission_public(s,True) for s in reversed(a.submissions)]
    return result

def detail(db,actor,id,admin=False):
    a=load(db,actor,id,admin)
    out=public(a,True)
    if admin:
        out["submissions"]=[s for s in out["submissions"] if s["status"]!="draft"]
        if out["current"] and out["current"]["status"]=="draft":
            out["current"]={"id":out["current"]["id"],"number":out["current"]["number"],"status":"draft"}
    out["history"]=[dict(id=h.id,action=h.action,actor_id=h.actor_id,created_at=h.created_at,changes=h.changes)
        for h in db.scalars(select(History).where(History.assignment_id==id).order_by(History.id.desc()).limit(100))]
    return out

def deadline(db,actor,id,payload):
    a=load(db,actor,id,True,True);require_version(a,payload)
    extend(db,actor,a,payload.deadline,payload.reason)
    save(db);return detail(db,actor,id,True)

def extend(db,actor,a,value,reason):
    if a.status=="approved" or value<=a.deadline or value<organization_today() or value>a.profile.end_date:
        fail("Extend an open assignment to a later date within the internship.",422)
    old=a.deadline;a.deadline=value;a.version+=1
    audit(db,actor,a.project,"deadline_changed",a,previous=str(old),revised=str(value),reason=reason)

def draft(db,actor,id,payload):
    a=load(db,actor,id,lock=True);require_version(a,payload)
    if a.status not in ("assigned","draft","revision_required"):fail("Only assigned or revision-required projects can be drafted.")
    if a.status=="draft": s=a.submissions[-1]
    else:
        s=Submission(assignment_id=a.id,number=len(a.submissions)+1,status="draft")
        db.add(s);db.flush()
    for k in ("description","note","repository_url"):setattr(s,k,getattr(payload,k))
    a.status="draft";a.version+=1
    audit(db,actor,a.project,"draft_saved",a,s)
    save(db);return detail(db,actor,id)

def current_draft(a,submission_id):
    if a.status!="draft" or not a.submissions or a.submissions[-1].id!=submission_id:fail("Current draft required.")
    return a.submissions[-1]

def reserve(key,provider):
    # Durable intent committed independently, before object creation. The queue
    # also covers process termination or a database failure after object upload.
    with get_session_factory()() as intent:
        intent.add(Cleanup(storage_key=key,provider=provider));intent.commit()

def cleanup_object(key,provider):
    try:
        target=storage.provider(provider)
        target.delete(key)
        with get_session_factory()() as db:
            row=db.scalar(select(Cleanup).where(Cleanup.storage_key==key).with_for_update())
            if row:db.delete(row);db.commit()
    except Exception:
        log.warning("Project storage cleanup pending; run the reconciliation command.")

def upload(db,actor,id,submission_id,version,upload):
    a=load(db,actor,id,lock=True)
    if a.version!=version:fail("Draft changed. Refresh and retry.")
    s=current_draft(a,submission_id);settings=get_settings()
    limit_attempts(actor.id,settings.project_uploads_per_hour)
    if len(s.files)>=settings.project_max_files:fail("Attachment count limit reached.",413)
    count=db.scalar(select(func.count(History.id)).where(History.actor_id==actor.id,History.action=="file_uploaded",
            History.created_at>=now()-timedelta(hours=1)))
    if count>=settings.project_uploads_per_hour:fail("Upload limit reached. Retry later.",429)
    metadata=storage.validate(upload,settings)
    if any(f.sha256==metadata["sha256"] for f in s.files):fail("This file is already attached.")
    if sum(f.size_bytes for f in s.files)+metadata["size_bytes"]>settings.project_max_total_bytes:fail("Submission size limit reached.",413)
    target=storage.provider();scan=storage.scan_file(upload.file);key=storage.new_key();reserve(key,target.name)
    try:
        target.put(key,upload.file,metadata["size_bytes"])
        f=File(**metadata,submission_id=s.id,storage_key=key,provider=target.name,uploader_id=actor.id,
               **scan)
        db.add(f);db.flush()
        intent=db.scalar(select(Cleanup).where(Cleanup.storage_key==key).with_for_update())
        if not intent:raise RuntimeError("Missing storage intent")
        db.delete(intent)
        a.version+=1;audit(db,actor,a.project,"file_uploaded",a,s,file_id=f.id,size_bytes=f.size_bytes,validation_status=f.validation_status,scan_engine=f.scan_engine)
        db.commit(); db.expire_all()
    except Exception:
        db.rollback()
        # Commit acknowledgement could be lost: do not delete blindly. Check the
        # committed DB state independently; if unavailable keep the durable intent.
        try:
            with get_session_factory()() as check:
                referenced=check.scalar(select(File.id).where(File.storage_key==key))
            if not referenced:cleanup_object(key,target.name)
        except Exception:log.warning("Project upload outcome requires reconciliation.")
        fail("Upload could not be persisted. Refresh before retrying.",503)
    return detail(db,actor,id)

def remove_file(db,actor,id,submission_id,file_id,version):
    a=load(db,actor,id,lock=True)
    if a.version!=version:fail("Draft changed. Refresh and retry.")
    s=current_draft(a,submission_id)
    f=next((f for f in s.files if f.id==file_id),None)
    if not f:fail("File not found.",404)
    key,provider=f.storage_key,f.provider
    db.add(Cleanup(storage_key=key,provider=provider));db.delete(f)
    a.version+=1;audit(db,actor,a.project,"file_removed",a,s,file_id=file_id)
    save(db);cleanup_object(key,provider)
    return detail(db,actor,id)

def submit(db,actor,id,payload):
    a=load(db,actor,id,lock=True);require_version(a,payload)
    s=current_draft(a,payload.submission_id)
    if not s.files and not s.repository_url:fail("Attach a file or a repository link before submitting.",422)
    s.status=a.status="submitted";s.submitted_at=now()
    s.requirements_snapshot={k:getattr(a.project,k) for k in ("title","description","objectives","instructions","deliverables")}
    s.requirements_snapshot["deadline"]=str(a.deadline)
    a.version+=1;audit(db,actor,a.project,"resubmitted" if s.number>1 else "submitted",a,s,late=organization_today()>a.deadline)
    save(db);return detail(db,actor,id)

def review(db,actor,id,payload):
    a=load(db,actor,id,True,True);require_version(a,payload)
    if a.status not in ("submitted","under_review") or not a.submissions or a.submissions[-1].id!=payload.submission_id:
        fail("Only the current submitted version can be reviewed.")
    s=a.submissions[-1];decision=payload.decision
    if decision=="under_review" and a.status!="submitted":fail("Review has already started.")
    if decision in ("feedback","revision_required") and len(payload.feedback)<5:fail("Provide meaningful feedback.",422)
    if decision=="approved" and any(not storage.downloadable(f) for f in s.files):
        fail("Quarantined attachments must be cleared by an authorized scanner before approval.",409)
    if payload.revised_deadline is not None:
        if decision!="revision_required" or not payload.deadline_reason:fail("Provide a reason for the revision deadline.",422)
        extend(db,actor,a,payload.revised_deadline,payload.deadline_reason)
    if decision!="feedback":
        s.status=a.status=decision
    elif a.status=="submitted":s.status=a.status="under_review"
    approved=now() if decision=="approved" else None
    if approved:a.completed_at=approved
    db.add(Review(submission_id=s.id,reviewer_id=actor.id,decision=decision,feedback=payload.feedback,approved_at=approved))
    a.version+=1;audit(db,actor,a.project,decision,a,s)
    save(db);return detail(db,actor,id,True)

def authorized_file(db,actor,id,file_id,admin):
    a=load(db,actor,id,admin)
    # Admin review of draft files is prohibited: intern drafts are not submitted.
    f=next((f for s in a.submissions if not admin or s.status!="draft" for f in s.files if f.id==file_id),None)
    if not f:fail("File not found.",404)
    if not storage.downloadable(f):fail("Attachment rejected or quarantined pending security review.",423)
    return f

def rescan(db,actor,id,file_id,payload):
    """Admin can retry quarantine, never supply or override a scanner verdict."""
    if not storage.scanner_configured():fail("Authorized scanner is not configured.",503)
    a=load(db,actor,id,True,True);require_version(a,payload)
    pair=next(((s,f) for s in a.submissions if s.status!="draft" for f in s.files if f.id==file_id),None)
    if not pair:fail("File not found.",404)
    s,f=pair
    if f.validation_status!="quarantined" and not (f.validation_status=="cleared" and not storage.downloadable(f)):
        fail("Only quarantined or unverified attachments can be rescanned.")
    target=storage.provider(f.provider)
    if f.size_bytes>get_settings().project_max_file_bytes:fail("Attachment exceeds scan limit.",413)
    try:
        stream,close=target.open(f.storage_key)
        with SpooledTemporaryFile(max_size=1024*1024,mode="w+b") as tmp:
            digest=sha256();size=0
            try:
                chunks=iter(lambda:stream.read(65536),b"") if hasattr(stream,"read") else iter(stream)
                for chunk in chunks:
                    size+=len(chunk)
                    if size>f.size_bytes:raise ValueError("Unexpected object size")
                    digest.update(chunk);tmp.write(chunk)
                if size!=f.size_bytes or digest.hexdigest()!=f.sha256:raise ValueError("Object integrity mismatch")
            finally:close()
            tmp.seek(0);result=storage.scan_file(tmp)
    except Exception:fail("Attachment could not be securely rescanned.",503)
    previous=f.validation_status
    for k,v in result.items():setattr(f,k,v)
    a.version+=1;audit(db,actor,a.project,"file_rescanned",a,s,file_id=f.id,previous=previous,
                      validation_status=f.validation_status,scan_engine=f.scan_engine)
    save(db);return detail(db,actor,id,True)
