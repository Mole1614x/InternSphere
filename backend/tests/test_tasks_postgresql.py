"""Live PostgreSQL task lifecycle, authorization, constraints and concurrency."""
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from secrets import token_urlsafe
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, func
from sqlalchemy.exc import IntegrityError
from app.core.config import Settings, get_settings
from app.core.security import create_access_token
from app.db.connection import get_session_factory
from app.main import app
from app.models import AssessmentSchedule, Department, InternProfile, TaskAssignment, TaskHistory, User
from app.schemas.auth import AdminCreateRequest
from app.services.auth import create_admin
from app.services.timeline import organization_today

pytestmark = pytest.mark.skipif(os.getenv("RUN_DB_INTEGRATION") != "1", reason="disposable PostgreSQL required")
ADMIN = "/api/v1/admin/tasks"
INTERN = "/api/v1/intern/tasks"

@pytest.fixture
def workspace():
    prefix = "task_" + uuid4().hex[:12]
    emails = [prefix + f"_{i}@example.com" for i in range(3)]
    password = token_urlsafe(24)
    settings = Settings(_env_file=None, jwt_secret_key=token_urlsafe(48), auth_cookie_secure=False)
    app.dependency_overrides[get_settings] = lambda: settings
    factory = get_session_factory()
    ids = []
    def headers(user):
        return {"Authorization": "Bearer " + create_access_token(user.id, user.auth_version, settings)}
    with factory() as db:
        user = create_admin(db, AdminCreateRequest(email=emails[0], full_name="Task Admin", password=password))
        admin_user = db.scalar(select(User).where(User.email == emails[0]))
        admin = headers(admin_user)
    today = organization_today()
    try:
        with TestClient(app) as client:
            deps = []
            for i in range(2):
                response = client.post("/api/v1/admin/departments", headers=admin, json={"name": prefix+str(i), "code": prefix+str(i)})
                assert response.status_code == 201, response.text
                deps.append(response.json()["id"])
            duration = next(d["id"] for d in client.get("/api/v1/admin/internship-durations", headers=admin).json() if d["code"]=="60_days")
            for i in range(2):
                r = client.post("/api/v1/admin/interns", headers=admin, json={"full_name":f"Task Intern {i}", "email":emails[i+1], "password":password, "department_id":deps[i], "duration_id":duration, "joining_date":str(today-timedelta(days=10))})
                assert r.status_code == 201, r.text
                ids.append(r.json()["id"])
            with factory() as db:
                people = [db.get(User, i) for i in ids]
                for u in people: u.must_change_password = False
                db.commit()
                intern, other = map(headers, people)
            yield client, admin, intern, other, ids, deps, today
    finally:
        app.dependency_overrides.clear()
        with factory() as db:
            users = select(User.id).where(User.email.in_(emails))
            task_ids = select(TaskAssignment.id).where(TaskAssignment.assigned_by_id.in_(users))
            db.execute(delete(TaskHistory).where(TaskHistory.task_id.in_(task_ids)))
            db.execute(delete(TaskAssignment).where(TaskAssignment.assigned_by_id.in_(users)))
            profiles = select(InternProfile.id).where(InternProfile.user_id.in_(users))
            db.execute(delete(AssessmentSchedule).where(AssessmentSchedule.intern_profile_id.in_(profiles)))
            db.execute(delete(InternProfile).where(InternProfile.user_id.in_(users)))
            db.execute(delete(User).where(User.email.in_(emails)))
            db.execute(delete(Department).where(Department.code.startswith(prefix)))
            db.commit()

def payload(w, **extra):
    _, _, _, _, ids, deps, today = w
    return dict(title="Morning model review", description="Review output and note findings.", intern_user_id=ids[0],
                department_id=deps[0], assigned_date=str(today), scheduled_date=str(today), due_date=str(today),
                period="morning", priority="high", request_id=str(uuid4()), **{}) | extra

def create(w, **extra):
    c,a,*_=w
    r=c.post(ADMIN,headers=a,json=payload(w,**extra))
    assert r.status_code==201,r.text
    return r.json()

def test_assignment_and_filter_validation(workspace):
    c,a,i,o,ids,deps,today=workspace
    assert c.get(ADMIN).status_code==401
    assert c.get(ADMIN,headers=i).status_code==403
    assert c.get(INTERN,headers=a).status_code==403
    for invalid in [dict(priority="critical"),dict(department_id=deps[1]),dict(intern_user_id=999999),
                    dict(due_date=str(today-timedelta(days=1))),dict(title="   "),dict(assigned_date=str(today+timedelta(days=1)))]:
        r=c.post(ADMIN,headers=a,json=payload(workspace,**invalid))
        assert r.status_code in (404,422),r.text
    first=create(workspace)
    second=create(workspace,title="Evening synthesis",period="evening",priority="low")
    q=c.get(ADMIN,headers=a,params={"intern_user_id":ids[0],"q":"morning","period":"morning","priority":"high","assigned_date":str(today),"due_date":str(today),"page_size":1}).json()
    assert q["total"]==1 and q["items"][0]["id"]==first["id"]
    q=c.get(INTERN,headers=i,params={"page_size":1,"page":2}).json()
    assert q["total"]==2 and len(q["items"])==1
    assert c.get(INTERN,headers=o).json()["total"]==0
    assert c.get(INTERN+"/"+str(first["id"]),headers=o).status_code==404
    assert c.get(INTERN+"/"+str(first["id"])+"/history",headers=o).status_code==404
    assert c.patch(INTERN+"/"+str(first["id"])+"/status",headers=o,json={"version":1,"status":"completed"}).status_code==404
    assert c.patch(INTERN+"/"+str(first["id"])+"/status",headers=i,json={"version":1,"status":"completed","priority":"urgent"}).status_code==422
    assert c.get(INTERN+"/today",headers=i).json()["total"]==2
    assert c.get(INTERN+"/dashboard",headers=i).json()["today_summary"]["total"]==2
    assert c.get(ADMIN+"/summary",headers=a,params={"department_id":deps[0]}).json()["total"]==2

def test_lifecycle_blocker_completion_and_audit(workspace):
    c,a,i,o,ids,deps,today=workspace
    t=create(workspace); admin=ADMIN+"/"+str(t["id"]); path=INTERN+"/"+str(t["id"])+"/status"
    def patch(version,status,**fields):return c.patch(path,headers=i,json={"version":version,"status":status,**fields})
    assert patch(1,"blocked",blocker_reason="Need dataset").status_code==409
    assert patch(1,"in_progress",remarks="Started review").status_code==200
    assert patch(1,"completed").status_code==409
    assert patch(2,"blocked").status_code==422
    r=patch(2,"blocked",blocker_reason="Need dataset access")
    assert r.status_code==200,r.text
    assert c.get(admin,headers=a).json()["blocker_reason"]=="Need dataset access"
    assert c.patch(admin,headers=a,json={"version":3,"priority":"urgent"}).json()["remarks"]=="Started review"
    assert patch(4,"completed").status_code==409
    assert patch(4,"in_progress").status_code==200
    r=patch(5,"completed",remarks="Results documented")
    assert r.status_code==200,r.text
    assert r.json()["completed_at"] and r.json()["blocker_reason"] is None and not r.json()["overdue"]
    assert patch(6,"in_progress").status_code==409
    assert c.patch(admin,headers=a,json={"version":6,"cancel_reason":"No longer needed"}).status_code==409
    h=c.get(admin+"/history",headers=a).json()["items"]
    assert len(h)==6 and h[0]["new_status"]=="completed"
    assert any(x["blocker_reason"]=="Need dataset access" for x in h)
    assert c.get(INTERN+"/summary",headers=i).json()["completion_percentage"]==100

def test_reassign_historical_department_cancel_and_disabled(workspace):
    c,a,i,o,ids,deps,today=workspace
    t=create(workspace); path=ADMIN+"/"+str(t["id"])
    r=c.patch(path,headers=a,json={"version":1,"intern_user_id":ids[1],"department_id":deps[1]})
    assert r.status_code==200,r.text
    assert r.json()["intern_user_id"]==ids[1] and r.json()["department_id"]==deps[1] and r.json()["intern_name"]=="Task Intern 1"
    assert c.get(INTERN+"/"+str(t["id"]),headers=i).status_code==404
    assert c.get(INTERN+"/"+str(t["id"])+"/history",headers=o).json()["total"]==1
    assert c.get(ADMIN+"/"+str(t["id"])+"/history",headers=a).json()["total"]==2
    assert c.patch("/api/v1/admin/interns/"+str(ids[1]),headers=a,json={"department_id":deps[0]}).status_code==200
    assert c.get(path,headers=a).json()["department_id"]==deps[1]
    assert c.patch(path,headers=a,json={"version":2,"cancel_reason":"Work no longer needed"}).json()["status"]=="cancelled"
    assert c.get(INTERN+"/summary",headers=o).json()["completion_percentage"]==0
    assert c.patch("/api/v1/admin/interns/"+str(ids[1]),headers=a,json={"is_active":False}).status_code==200
    assert c.post(ADMIN,headers=a,json=payload(workspace,intern_user_id=ids[1],department_id=deps[0])).status_code==409
    assert c.get(INTERN,headers=o).status_code==401

def test_idempotency_and_concurrent_status(workspace):
    c,a,i,o,ids,deps,today=workspace
    data=payload(workspace)
    def call_create(_):
        with TestClient(app) as client:
            return client.post(ADMIN,headers=a,json=data)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses=list(pool.map(call_create,range(2)))
    assert all(r.status_code==201 for r in responses),[r.text for r in responses]
    assert responses[0].json()["id"]==responses[1].json()["id"]
    task_id=responses[0].json()["id"]
    assert c.post(ADMIN,headers=a,json={**data,"title":"Different"}).status_code==409
    def status_change(status):
        with TestClient(app) as client:
            return client.patch(INTERN+"/"+str(task_id)+"/status",headers=i,json={"version":1,"status":status})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(status_change,["in_progress","completed"]))
    assert sorted(r.status_code for r in results)==[200,409]
    assert c.get(ADMIN+"/"+str(task_id)+"/history",headers=a).json()["total"]==2

def test_overdue_organization_day_and_db_constraints(workspace,monkeypatch):
    c,a,i,o,ids,deps,today=workspace
    t=create(workspace,assigned_date=str(today-timedelta(days=1)),scheduled_date=str(today-timedelta(days=1)),due_date=str(today-timedelta(days=1)))
    assert t["overdue"]
    assert c.get(INTERN+"/summary",headers=i).json()["overdue"]==1
    t2=create(workspace,title="Due today")
    assert not t2["overdue"]
    assert c.get(INTERN,headers=i,params={"overdue":"true"}).json()["total"]==1
    r=c.patch(INTERN+"/"+str(t["id"])+"/status",headers=i,json={"version":1,"status":"completed"})
    assert r.status_code==200 and not r.json()["overdue"]
    assert c.get(INTERN+"/summary",headers=i).json()["overdue"]==0
    with get_session_factory()() as db:
        row=db.get(TaskAssignment,t2["id"]);row.status="completed"
        with pytest.raises(IntegrityError):db.commit()
        db.rollback()
        assert db.get(TaskAssignment,t2["id"]).status=="not_started"
        assert db.scalar(select(func.count()).select_from(TaskHistory).where(TaskHistory.task_id==t2["id"]))==1

def test_deadline_crosses_indian_midnight(workspace, monkeypatch):
    from datetime import datetime, time, timezone
    from zoneinfo import ZoneInfo
    from app.services import timeline as clock
    c,a,i,o,ids,deps,today=workspace
    task=create(workspace)
    midnight=datetime.combine(today+timedelta(days=1),time.min,ZoneInfo("Asia/Kolkata"))
    class Before(datetime):
        @classmethod
        def now(cls,tz=None):
            return (midnight-timedelta(seconds=1)).astimezone(tz)
    class After(datetime):
        @classmethod
        def now(cls,tz=None):
            return midnight.astimezone(tz)
    monkeypatch.setattr(clock,"datetime",Before)
    assert c.get(INTERN+"/"+str(task["id"]),headers=i).json()["overdue"] is False
    monkeypatch.setattr(clock,"datetime",After)
    assert c.get(INTERN+"/"+str(task["id"]),headers=i).json()["overdue"] is True

def test_explicit_pending_filter_history_and_summary(workspace):
    c,a,i,o,ids,deps,today=workspace
    task=create(workspace)
    create(workspace,title="Other open task")
    path=INTERN+"/"+str(task["id"])
    assert c.patch(path+"/status",headers=i,json={"version":1,"status":"pending","remarks":"Waiting for review"}).status_code==200
    assert c.get(INTERN,headers=i,params={"status":"pending"}).json()["total"]==1
    assert c.get(INTERN,headers=i,params={"status":"open"}).json()["total"]==2
    assert c.get(ADMIN,headers=a,params={"status":"pending","intern_user_id":ids[0]}).json()["total"]==1
    summary=c.get(INTERN+"/summary",headers=i).json()
    assert summary["pending_status"]==1 and summary["pending"]==2
    assert c.patch(path+"/status",headers=o,json={"version":2,"status":"in_progress"}).status_code==404
    assert c.patch(path+"/status",headers=i,json={"version":2,"status":"in_progress"}).status_code==200
    assert c.get(path+"/history",headers=i).json()["items"][0]["previous_status"]=="pending"
