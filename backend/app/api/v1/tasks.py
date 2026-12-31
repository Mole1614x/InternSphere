"""Role-scoped task CRUD, history, status transitions and dashboard metrics."""
from datetime import date
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy import select
from app.api.dependencies import AdminUser, InternUser, DBSession
from app.models import TaskAssignment as Task, TaskHistory
from app.schemas.organization import Page
from app.schemas.tasks import (TaskCreate, TaskPatch, TaskStatusPatch, TaskPublic,
                               HistoryPublic, TaskSummary, TaskDashboard, TaskEvent, Priority, Period)
from app.services import tasks as svc
from app.services.timeline import organization_today

router = APIRouter(tags=["Daily tasks"])
FilterStatus = Literal["not_started", "in_progress", "blocked", "completed", "cancelled", "pending", "open"]
DateView = Literal["today", "upcoming", "all"]

class Filters:
    def __init__(self, q: str = Query("", max_length=180), status: FilterStatus | None = None,
                 period: Period | None = None, priority: Priority | None = None,
                 assigned_date: date | None = None, scheduled_date: date | None = None,
                 due_date: date | None = None, due_from: date | None = None, due_to: date | None = None,
                 overdue: bool | None = None, view: DateView = "all"):
        self.today = organization_today()
        if due_from and due_to and due_from > due_to:
            raise HTTPException(422, "Invalid deadline range.")
        self.values = []
        if q.strip():
            self.values.append(Task.title.icontains(q.strip(), autoescape=True))
        if status == "open":
            self.values.append(Task.status.in_(svc.OPEN))
        elif status:
            self.values.append(Task.status == status)
        for column, value in ((Task.period, period), (Task.priority, priority),
                              (Task.assigned_date, assigned_date), (Task.scheduled_date, scheduled_date),
                              (Task.due_date, due_date)):
            if value is not None:
                self.values.append(column == value)
        if due_from:
            self.values.append(Task.due_date >= due_from)
        if due_to:
            self.values.append(Task.due_date <= due_to)
        if overdue is not None:
            self.values.append(svc.overdue(self.today) if overdue else ~svc.overdue(self.today))
        if view == "today":
            self.values.append(Task.scheduled_date == self.today)
        elif view == "upcoming":
            self.values.extend([Task.scheduled_date > self.today, Task.status.in_(svc.OPEN)])

TaskFilters = Annotated[Filters, Depends()]
PageNumber = Annotated[int, Query(ge=1, le=100000)]
PageSize = Annotated[int, Query(ge=1, le=100)]

def admin_filters(filters, intern_id, department):
    return [*filters.values, *([Task.intern_user_id == intern_id] if intern_id else []),
            *([Task.department_id == department] if department else [])]

def dashboard(db, owner=None):
    today = organization_today()
    filters = [Task.intern_user_id == owner] if owner is not None else []
    today_filters = [*filters, Task.scheduled_date == today]
    events = select(TaskHistory).join(Task).where(*filters)
    if owner is not None:
        events = events.where(TaskHistory.intern_user_id == owner)
    # No descriptions, names, remarks or blocker text in compact activity snapshots.
    rows = db.scalars(events.order_by(TaskHistory.id.desc()).limit(30))
    return TaskDashboard(
        organization_date=today, summary=svc.summarize(db, filters, today),
        today_summary=svc.summarize(db, today_filters, today),
        today_tasks=svc.listing(db, today_filters, today, 1, 5)["items"] if owner is not None else [],
        events=[TaskEvent(id=h.id, task_id=h.task_id, actor_id=h.actor_id, action=h.action,
                          new_status=h.new_status, created_at=h.created_at) for h in rows])

@router.get("/admin/tasks", response_model=Page[TaskPublic])
def admin_list(admin: AdminUser, db: DBSession, filters: TaskFilters,
               intern_user_id: int | None = None, department_id: int | None = None,
               page: PageNumber = 1, page_size: PageSize = 20):
    return svc.listing(db, admin_filters(filters, intern_user_id, department_id), filters.today, page, page_size)

@router.post("/admin/tasks", response_model=TaskPublic, status_code=201)
def admin_create(payload: TaskCreate, admin: AdminUser, db: DBSession):
    return svc.create(db, admin, payload)

@router.get("/admin/tasks/summary", response_model=TaskSummary)
def admin_summary(admin: AdminUser, db: DBSession, filters: TaskFilters,
                  intern_user_id: int | None = None, department_id: int | None = None):
    return svc.summarize(db, admin_filters(filters, intern_user_id, department_id), filters.today)

@router.get("/admin/tasks/dashboard", response_model=TaskDashboard)
def admin_dashboard(admin: AdminUser, db: DBSession):
    return dashboard(db)

@router.get("/admin/tasks/{task_id}", response_model=TaskPublic)
def admin_detail(task_id: int, admin: AdminUser, db: DBSession):
    return svc.public(svc.get_task(db, task_id), organization_today())

@router.patch("/admin/tasks/{task_id}", response_model=TaskPublic)
def admin_edit(task_id: int, payload: TaskPatch, admin: AdminUser, db: DBSession):
    return svc.edit(db, admin, task_id, payload)

@router.get("/admin/tasks/{task_id}/history", response_model=Page[HistoryPublic])
def admin_history(task_id: int, admin: AdminUser, db: DBSession, page: PageNumber = 1, page_size: PageSize = 20):
    return svc.history(db, task_id, None, page, page_size)

@router.get("/intern/tasks", response_model=Page[TaskPublic])
def intern_list(intern: InternUser, db: DBSession, filters: TaskFilters, page: PageNumber = 1, page_size: PageSize = 20):
    return svc.listing(db, [Task.intern_user_id == intern.id, *filters.values], filters.today, page, page_size)

@router.get("/intern/tasks/today", response_model=Page[TaskPublic])
def intern_today(intern: InternUser, db: DBSession, filters: TaskFilters, page: PageNumber = 1, page_size: PageSize = 20):
    return svc.listing(db, [Task.intern_user_id == intern.id, Task.scheduled_date == filters.today, *filters.values], filters.today, page, page_size)

@router.get("/intern/tasks/summary", response_model=TaskSummary)
def intern_summary(intern: InternUser, db: DBSession, filters: TaskFilters):
    return svc.summarize(db, [Task.intern_user_id == intern.id, *filters.values], filters.today)

@router.get("/intern/tasks/dashboard", response_model=TaskDashboard)
def intern_dashboard(intern: InternUser, db: DBSession):
    return dashboard(db, intern.id)

@router.get("/intern/tasks/{task_id}", response_model=TaskPublic)
def intern_detail(task_id: int, intern: InternUser, db: DBSession):
    return svc.public(svc.get_task(db, task_id, intern.id), organization_today())

@router.patch("/intern/tasks/{task_id}/status", response_model=TaskPublic)
def intern_status(task_id: int, payload: TaskStatusPatch, intern: InternUser, db: DBSession):
    return svc.change_status(db, intern, task_id, payload)

@router.get("/intern/tasks/{task_id}/history", response_model=Page[HistoryPublic])
def intern_history(task_id: int, intern: InternUser, db: DBSession, page: PageNumber = 1, page_size: PageSize = 20):
    return svc.history(db, task_id, intern.id, page, page_size)
