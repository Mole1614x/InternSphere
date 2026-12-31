"""All-or-nothing task operations with durable receipts and request replay."""
from datetime import date
from hashlib import sha256
from typing import Literal, Annotated
from uuid import UUID,uuid5
from fastapi import APIRouter,HTTPException
from pydantic import BaseModel, ConfigDict,Field,model_validator
from sqlalchemy import select,func
from sqlalchemy.exc import IntegrityError
from app.api.dependencies import AdminUser,DBSession
from app.models import BulkTaskOperation,TaskAssignment,User,InternProfile,Department
from app.schemas.tasks import Title,Description,Priority,Period,TaskCreate
from app.services import tasks as svc
from app.services.timeline import organization_today
router=APIRouter(prefix="/admin/task-batches",tags=["Bulk tasks"])
Id=Annotated[int,Field(gt=0)]
class Assign(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
    request_id:UUID
    department_id:Id
    intern_user_ids:list[Id]=Field(min_length=1,max_length=100)
    title:Title; description:Description
    scheduled_date:date;due_date:date
    period:Period;priority:Priority
    confirm:Literal[True]
    @model_validator(mode="after")
    def unique(self):
        if len(set(self.intern_user_ids))!=len(self.intern_user_ids):raise ValueError("Duplicate recipients")
        self.intern_user_ids.sort();return self
class Target(BaseModel):
    model_config=ConfigDict(extra="forbid")
    id:Id;version:Id
class Modify(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
    request_id:UUID
    department_id:Id
    tasks:list[Target]=Field(min_length=1,max_length=100)
    operation:Literal["deadline","cancel"]
    due_date:date|None=None
    reason:str=Field(min_length=5,max_length=1000)
    confirm:Literal[True]
    @model_validator(mode="after")
    def check(self):
        if len({t.id for t in self.tasks})!=len(self.tasks):raise ValueError("Duplicate tasks")
        if (self.operation=="deadline")!=(self.due_date is not None):raise ValueError("Deadline required only for deadline update")
        self.tasks.sort(key=lambda t:t.id);return self
def receipt(row):
    return dict(id=row.id,operation=row.operation,department_id=row.department_id,task_ids=row.affected_task_ids,
                affected=len(row.affected_task_ids),created_at=row.created_at)
def begin(db,actor,payload,operation):
    fingerprint=sha256((operation+payload.model_dump_json()).encode()).hexdigest()
    # Same key serializes concurrent replays, independent of the selected recipients.
    lock=int.from_bytes(sha256(f"{actor.id}:{payload.request_id}".encode()).digest()[:8],"big",signed=True)
    db.execute(select(func.pg_advisory_xact_lock(lock)))
    existing=db.scalar(select(BulkTaskOperation).where(BulkTaskOperation.actor_id==actor.id,BulkTaskOperation.request_id==payload.request_id))
    if existing and existing.request_hash!=fingerprint:raise HTTPException(409,"Request identifier already used.")
    return existing,fingerprint
def finish(db,actor,payload,operation,fingerprint,ids,reason=None):
    row=BulkTaskOperation(actor_id=actor.id,request_id=payload.request_id,request_hash=fingerprint,
        operation=operation,department_id=payload.department_id,affected_task_ids=ids,reason=reason)
    db.add(row)
    try:db.flush();db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Batch conflict; refresh and retry.") from None
    return receipt(row)

@router.get("/eligible/{department_id}")
def eligible(department_id:int,admin:AdminUser,db:DBSession):
    dept=db.get(Department,department_id)
    if not dept or not dept.is_active:raise HTTPException(404,"Active department not found.")
    rows=db.execute(select(User.id,User.full_name,InternProfile.joining_date,InternProfile.end_date).join(User.intern_profile)
        .where(User.is_active.is_(True),InternProfile.department_id==department_id,InternProfile.end_date>=organization_today())
        .order_by(User.full_name,User.id).limit(501)).all()
    if len(rows)>500:raise HTTPException(422,"Department exceeds 500 recipients; use individual assignment or smaller groups.")
    return {"items":[dict(id=r.id,name=r.full_name,joining_date=r.joining_date,end_date=r.end_date) for r in rows],"max_batch":100}

@router.post("")
def allocate(payload:Assign,admin:AdminUser,db:DBSession):
    existing,fingerprint=begin(db,admin,payload,"assign")
    if existing:return receipt(existing)
    today=organization_today()
    ids=[]
    # Validate and lock every recipient before any task is inserted.
    for uid in payload.intern_user_ids:
        profile=svc.eligible(db,uid,payload.department_id,today)
        svc.validate_dates(dict(assigned_date=today,scheduled_date=payload.scheduled_date,due_date=payload.due_date),profile,today)
    for uid in payload.intern_user_ids:
        fields=dict(title=payload.title,description=payload.description,intern_user_id=uid,department_id=payload.department_id,
            assigned_date=today,scheduled_date=payload.scheduled_date,due_date=payload.due_date,period=payload.period,priority=payload.priority,
            request_id=uuid5(payload.request_id,str(uid)))
        task=TaskAssignment(**fields,assigned_by_id=admin.id,request_hash=sha256(TaskCreate(**fields).model_dump_json().encode()).hexdigest(),status="not_started")
        db.add(task);db.flush();svc.audit(db,task,admin.id,"created",changes={"bulk_request":str(payload.request_id)});ids.append(task.id)
    return finish(db,admin,payload,"assign",fingerprint,ids)

@router.post("/modify")
def modify(payload:Modify,admin:AdminUser,db:DBSession):
    existing,fingerprint=begin(db,admin,payload,payload.operation)
    if existing:return receipt(existing)
    today=organization_today();ids=[]
    for target in payload.tasks:
        task=svc.get_task(db,target.id,lock=True);svc.check_version(task,target.version)
        if task.department_id!=payload.department_id:raise HTTPException(422,"Task outside selected department.")
        if task.status not in svc.OPEN:raise HTTPException(409,"Only open tasks can be modified.")
        previous=task.status
        if payload.operation=="cancel":
            blocker=task.blocker_reason;task.status="cancelled";task.blocker_reason=None
            svc.audit(db,task,admin.id,"cancelled",previous,payload.reason,blocker,{"bulk_request":str(payload.request_id)})
        else:
            svc.validate_dates(dict(assigned_date=task.assigned_date,scheduled_date=task.scheduled_date,due_date=payload.due_date),task.intern_profile,today)
            old=task.due_date
            if old==payload.due_date:raise HTTPException(422,"Deadline is unchanged.")
            task.due_date=payload.due_date
            svc.audit(db,task,admin.id,"edited",previous,changes={"due_date":{"before":str(old),"after":str(task.due_date)},"reason":payload.reason,"bulk_request":str(payload.request_id)})
        task.version+=1;ids.append(task.id)
    return finish(db,admin,payload,payload.operation,fingerprint,ids,payload.reason)

@router.get("")
def batches(admin:AdminUser,db:DBSession):
    rows=list(db.scalars(select(BulkTaskOperation).order_by(BulkTaskOperation.id.desc()).limit(100)))
    ids={i for r in rows for i in r.affected_task_ids}
    statuses=dict(db.execute(select(TaskAssignment.id,TaskAssignment.status).where(TaskAssignment.id.in_(ids))).all())
    return {"items":[receipt(r)|{"completed":sum(statuses.get(i)=="completed" for i in r.affected_task_ids),
                               "cancelled":sum(statuses.get(i)=="cancelled" for i in r.affected_task_ids)} for r in rows]}
