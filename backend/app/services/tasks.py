"""Transactional task business rules, scoped queries and server-side aggregates."""
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload
from fastapi import HTTPException
from app.api.v1.interns import find_intern, department_for_assignment
from app.models import TaskAssignment as Task, TaskHistory, InternProfile
from app.schemas.tasks import TaskPublic, TaskSummary, HistoryPublic
from app.services.timeline import organization_today

OPEN = ("not_started", "in_progress", "pending", "blocked")
TERMINAL = ("completed", "cancelled")
TRANSITIONS = {
    "not_started": {"in_progress", "pending", "completed"},
    "in_progress": {"pending", "blocked", "completed"},
    "pending": {"in_progress", "blocked", "completed"},
    "blocked": {"in_progress", "pending"},
}

def overdue(today):
    return (Task.due_date < today) & Task.status.in_(OPEN)

def task_query():
    return select(Task).options(joinedload(Task.department), joinedload(Task.assigned_by),
                                joinedload(Task.intern_profile).joinedload(InternProfile.user))

def public(task, today):
    return TaskPublic.model_validate(dict(
        **{key: getattr(task, key) for key in (
            "id", "title", "description", "intern_user_id", "department_id", "assigned_by_id",
            "assigned_date", "scheduled_date", "due_date", "period", "priority", "status",
            "remarks", "blocker_reason", "completed_at", "created_at", "updated_at", "version")},
        intern_name=task.intern_profile.user.full_name, department_name=task.department.name,
        assigned_by_name=task.assigned_by.full_name,
        overdue=task.status in OPEN and task.due_date < today))

def get_task(db, task_id, owner=None, *, lock=False):
    stmt = task_query().where(Task.id == task_id).execution_options(populate_existing=True)
    if owner is not None:
        stmt = stmt.where(Task.intern_user_id == owner)
    if lock:
        stmt = stmt.with_for_update(of=Task).execution_options(populate_existing=True)
    task = db.scalar(stmt)
    if task is None:
        raise HTTPException(404, "Task not found.")
    return task

def audit(db, task, actor, action, previous=None, remarks=None, blocker=None, changes=None):
    db.add(TaskHistory(task_id=task.id, actor_id=actor, intern_user_id=task.intern_user_id,
                       action=action, previous_status=previous, new_status=task.status,
                       remarks=remarks, blocker_reason=blocker, changes=changes or {}))

def validate_dates(fields, profile, today):
    assigned, scheduled, due = (fields[k] for k in ("assigned_date", "scheduled_date", "due_date"))
    if not assigned <= scheduled <= due or assigned > today:
        raise HTTPException(422, "Assignment date must be today or earlier and no later than work date or deadline.")
    if not profile.joining_date <= scheduled <= due <= profile.end_date:
        raise HTTPException(422, "Scheduled date and deadline must be within the internship.")

def eligible(db, intern_id, department_id, today):
    user = find_intern(db, intern_id, lock=True)
    profile = user.intern_profile
    if not user.is_active or profile.end_date < today:
        raise HTTPException(409, "Inactive or completed internships cannot receive new tasks.")
    if profile.department_id != department_id:
        raise HTTPException(422, "Intern does not belong to the selected department.")
    department_for_assignment(db, department_id)
    return profile

def commit(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Task could not be saved because records changed. Refresh and retry.") from None

def create(db, actor, payload):
    today = organization_today()
    fingerprint = sha256(payload.model_dump_json().encode()).hexdigest()
    def existing():
        return db.scalar(task_query().where(Task.assigned_by_id == actor.id, Task.request_id == payload.request_id))
    def reused(task):
        if task.request_hash != fingerprint:
            raise HTTPException(409, "This request ID was already used for another assignment.")
        return public(task, today)
    if task := existing():
        return reused(task)
    profile = eligible(db, payload.intern_user_id, payload.department_id, today)
    if task := existing():  # serialize repeated create after locking intern
        return reused(task)
    validate_dates(payload.model_dump(), profile, today)
    task = Task(**payload.model_dump(), assigned_by_id=actor.id, request_hash=fingerprint, status="not_started")
    db.add(task)
    try:
        db.flush()
        audit(db, task, actor.id, "created")
        db.commit()
    except IntegrityError:
        db.rollback()
        if task := existing():
            return reused(task)
        raise HTTPException(409, "Conflicting assignment. Refresh and retry.") from None
    return public(get_task(db, task.id), today)

def check_version(task, version):
    if task.version != version:
        raise HTTPException(409, "Task changed elsewhere. Refresh before trying again.")
    if task.status in TERMINAL:
        raise HTTPException(409, "Completed or cancelled tasks cannot be changed.")

def json_value(value):
    return value.isoformat() if isinstance(value, date) else value

def edit(db, actor, task_id, payload):
    today = organization_today()
    task = get_task(db, task_id, lock=True)
    check_version(task, payload.version)
    previous = task.status
    fields = payload.model_dump(exclude_unset=True, exclude={"version"})
    if "cancel_reason" in fields:
        old_blocker = task.blocker_reason
        task.status, task.blocker_reason = "cancelled", None
        task.version += 1
        audit(db, task, actor.id, "cancelled", previous, fields["cancel_reason"], old_blocker)
    else:
        reassign = fields.get("intern_user_id", task.intern_user_id) != task.intern_user_id
        if reassign:
            if task.status != "not_started":
                raise HTTPException(409, "Only tasks that have not started can be reassigned.")
            profile = eligible(db, fields["intern_user_id"], fields["department_id"], today)
        else:
            if fields.get("department_id", task.department_id) != task.department_id:
                raise HTTPException(422, "Historical department cannot be changed without reassignment.")
            profile = task.intern_profile
        if reassign or {"assigned_date", "scheduled_date", "due_date"} & fields.keys():
            validate_dates({k: fields.get(k, getattr(task, k)) for k in ("assigned_date", "scheduled_date", "due_date")}, profile, today)
        changes = {k: {"before": json_value(getattr(task, k)), "after": json_value(v)}
                   for k, v in fields.items() if getattr(task, k) != v}
        if not changes:
            raise HTTPException(422, "No task fields changed.")
        for key, value in fields.items():
            setattr(task, key, value)
        if reassign:
            task.remarks = None
        task.version += 1
        # Remember the prior owner and remarks in admin-only history.
        audit(db, task, actor.id, "reassigned" if reassign else "edited", previous,
              changes=changes)
    commit(db)
    return public(get_task(db, task_id), today)

def change_status(db, actor, task_id, payload):
    today = organization_today()
    task = get_task(db, task_id, owner=actor.id, lock=True)
    check_version(task, payload.version)
    previous = task.status
    if payload.status != previous and payload.status not in TRANSITIONS.get(previous, set()):
        raise HTTPException(409, "That task status transition is not permitted.")
    if payload.status == previous and (payload.remarks is None or payload.remarks == task.remarks) and payload.blocker_reason == task.blocker_reason:
        raise HTTPException(422, "No status or remarks changed.")
    old_blocker = task.blocker_reason
    task.status = payload.status
    task.blocker_reason = payload.blocker_reason
    if payload.remarks is not None:
        task.remarks = payload.remarks
    if task.status == "completed":
        task.completed_at = datetime.now(timezone.utc)
    task.version += 1
    audit(db, task, actor.id, "remarked" if previous == task.status else "status_changed",
          previous, payload.remarks, payload.blocker_reason or old_blocker)
    commit(db)
    return public(get_task(db, task_id, owner=actor.id), today)

def summarize(db, filters, today):
    conditions = {status: Task.status == status for status in ("not_started", "in_progress", "blocked", "completed", "cancelled")}
    conditions.update(pending=Task.status.in_(OPEN), pending_status=Task.status == "pending", overdue=overdue(today),
                      due_soon=Task.status.in_(OPEN) & Task.due_date.between(today, today + timedelta(days=2)))
    counts = db.execute(select(func.count().label("total"), *[
        func.count().filter(condition).label(key) for key, condition in conditions.items()
    ]).select_from(Task).where(*filters)).mappings().one()
    eligible_count = counts["total"] - counts["cancelled"]
    return TaskSummary(**counts, completion_percentage=round(100 * counts["completed"] / eligible_count, 2) if eligible_count else 0)

def listing(db, filters, today, page, size):
    total = db.scalar(select(func.count()).select_from(Task).where(*filters))
    rows = db.scalars(task_query().where(*filters).order_by(Task.scheduled_date.desc(), Task.period.desc(), Task.id.desc())
                      .offset((page - 1) * size).limit(size))
    return {"items": [public(t, today) for t in rows], "total": total, "page": page, "page_size": size}

def history(db, task_id, owner, page, size):
    get_task(db, task_id, owner)
    filters = [TaskHistory.task_id == task_id]
    if owner is not None:
        filters.append(TaskHistory.intern_user_id == owner)
    total = db.scalar(select(func.count()).select_from(TaskHistory).where(*filters))
    rows = db.scalars(select(TaskHistory).options(joinedload(TaskHistory.actor)).where(*filters)
                      .order_by(TaskHistory.id.desc()).offset((page - 1) * size).limit(size))
    items = [HistoryPublic(id=h.id, task_id=h.task_id, actor_id=h.actor_id, actor_name=h.actor.full_name,
                           action=h.action, previous_status=h.previous_status, new_status=h.new_status,
                           remarks=h.remarks, blocker_reason=h.blocker_reason,
                           changes={} if owner is not None else h.changes, created_at=h.created_at) for h in rows]
    return {"items": items, "total": total, "page": page, "page_size": size}
