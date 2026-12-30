"""End-to-end organization API and database tests (disposable PostgreSQL only)."""
import os
from datetime import timedelta
from secrets import token_urlsafe
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, func
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings, get_settings
from app.core.rate_limit import login_limiter
from app.db.connection import get_session_factory
from app.main import app
from app.models import AssessmentSchedule, Department, InternProfile, InternshipDuration, User
from app.schemas.auth import AdminCreateRequest
from app.services.auth import create_admin
from app.services.timeline import organization_today

pytestmark=pytest.mark.skipif(os.getenv("RUN_DB_INTEGRATION")!="1",reason="disposable PostgreSQL required")


@pytest.fixture
def organization():
    suffix=uuid4().hex
    admin_email=f"org-admin-{suffix}@example.com"
    intern_email=f"org-intern-{suffix}@example.com"
    prefix=f"org_{suffix[:12]}"
    password=token_urlsafe(24)
    settings=Settings(_env_file=None,jwt_secret_key=token_urlsafe(48),auth_cookie_secure=False)
    app.dependency_overrides[get_settings]=lambda:settings
    login_limiter.clear()
    factory=get_session_factory()
    with factory() as db:
        create_admin(db,AdminCreateRequest(email=admin_email,full_name="Organization Test",password=password))
    try:
        with TestClient(app) as client:
            login=client.post("/api/v1/auth/login",json={"email":admin_email,"password":password})
            assert login.status_code==200,login.text
            headers={"Authorization":"Bearer "+login.json()["access_token"]}
            yield client,headers,intern_email,prefix,password
    finally:
        app.dependency_overrides.clear()
        login_limiter.clear()
        with factory() as db:
            ids=select(User.id).where(User.email.in_([admin_email,intern_email]))
            profiles=select(InternProfile.id).where(InternProfile.user_id.in_(ids))
            db.execute(delete(AssessmentSchedule).where(AssessmentSchedule.intern_profile_id.in_(profiles)))
            db.execute(delete(InternProfile).where(InternProfile.user_id.in_(ids)))
            db.execute(delete(User).where(User.email.in_([admin_email,intern_email])))
            db.execute(delete(Department).where(Department.code.startswith(prefix)))
            db.commit()


def test_complete_organization_flow(organization):
    client,admin,email,code,password=organization
    root="/api/v1/admin"
    department_path=root+"/departments"
    assert client.get(department_path).status_code==401
    seeded=client.get(department_path,headers=admin).json()
    assert seeded["total"]>=6
    name="Test "+code
    created=client.post(department_path,headers=admin,json={"name":"  "+name+"  ","code":code})
    assert created.status_code==201,created.text
    dept=created.json()
    assert dept["name"]==name and dept["total_interns"]==0
    duplicate=client.post(department_path,headers=admin,json={"name":name.upper(),"code":code+"_dup"})
    assert duplicate.status_code==409
    assert client.get(department_path,headers=admin,params={"q":code,"page_size":1}).json()["total"]==1
    endpoint=department_path+"/"+str(dept["id"])
    assert client.patch(endpoint,headers=admin,json={"is_active":False}).status_code==200
    durations=client.get(root+"/internship-durations",headers=admin).json()
    duration=next(d for d in durations if d["code"]=="60_days")
    join=organization_today()+timedelta(days=2)
    payload={"full_name":"Test Intern","email":email.upper(),"password":password,"department_id":dept["id"],
             "duration_id":duration["id"],"joining_date":str(join)}
    intern_path=root+"/interns"
    assert client.post(intern_path,headers=admin,json=payload).status_code==409
    with get_session_factory()() as db:
        assert db.scalar(select(User.id).where(User.email==email)) is None
    assert client.patch(endpoint,headers=admin,json={"is_active":True}).status_code==200
    response=client.post(intern_path,headers=admin,json=payload)
    assert response.status_code==201,response.text
    assert "password_hash" not in response.text and password not in response.text
    user=response.json(); uid=user["id"]; profile=user["intern_profile"]
    assert profile["end_date"]==str(join+timedelta(days=59))
    assert profile["current_day"]==0 and profile["next_assessment"]["milestone_day"]==15
    assert client.post(intern_path,headers=admin,json=payload).status_code==409
    assert client.get(endpoint,headers=admin).json()["total_interns"]==1
    assert client.get(intern_path,headers=admin,params={"q":email,"internship_status":"upcoming"}).json()["total"]==1
    records=client.get(root+"/assessments",headers=admin,params={"intern_user_id":uid}).json()["items"]
    assert [r["milestone_day"] for r in records]==[15,30,45,60]
    assert all(r["scheduled_date"]==str(join+timedelta(days=r["milestone_day"]-1)) for r in records)
    with get_session_factory()() as db:
        stored=db.get(User,uid)
        assert stored.password_hash.startswith("$argon2id$") and stored.must_change_password
        assert db.scalar(select(func.count()).select_from(AssessmentSchedule).where(AssessmentSchedule.intern_profile_id==profile["id"]))==4
        # Unique sequence enforced by PostgreSQL, not just UI.
        with pytest.raises(IntegrityError):
            with db.begin_nested():
                db.add(AssessmentSchedule(intern_profile_id=profile["id"],sequence=1,milestone_day=15,scheduled_date=join+timedelta(days=14)))
                db.flush()
    auth=client.post("/api/v1/auth/login",json={"email":email,"password":password})
    intern={"Authorization":"Bearer "+auth.json()["access_token"]}
    assert client.get("/api/v1/intern/assessments",headers=intern).status_code==403
    changed=client.post("/api/v1/auth/change-password",headers=intern,json={"current_password":password,"new_password":token_urlsafe(24)})
    assert changed.status_code==200,changed.text
    intern={"Authorization":"Bearer "+changed.json()["access_token"]}
    assert client.get(root+"/interns",headers=intern).status_code==403
    assert client.get(department_path,headers=intern).status_code==403
    assert len(client.get("/api/v1/intern/assessments",headers=intern).json())==4
    # Future changes are reconciled; completed history is immutable under profile edits.
    thirty=next(d for d in durations if d["code"]=="30_days")
    updated=client.patch(intern_path+"/"+str(uid),headers=admin,json={"duration_id":thirty["id"],"full_name":"Updated Intern"})
    assert updated.status_code==200,updated.text
    assert len(client.get("/api/v1/intern/assessments",headers=intern).json())==2
    with get_session_factory()() as db:
        row=db.scalar(select(AssessmentSchedule).where(AssessmentSchedule.intern_profile_id==profile["id"],AssessmentSchedule.sequence==1))
        row.status="completed"; db.commit()
    denied=client.patch(intern_path+"/"+str(uid),headers=admin,json={"joining_date":str(join+timedelta(days=1))})
    assert denied.status_code==409
    assert client.get("/api/v1/intern/assessments",headers=intern).json()[0]["status"]=="completed"
    # Inactive department retains current assignment; deactivation revokes the existing JWT.
    assert client.patch(endpoint,headers=admin,json={"is_active":False}).status_code==200
    assert client.patch(intern_path+"/"+str(uid),headers=admin,json={"is_active":False}).status_code==200
    assert client.get("/api/v1/auth/me",headers=intern).status_code==401
    assert client.patch(intern_path+"/"+str(uid),headers=admin,json={"is_active":True}).status_code==200
    assert client.get("/api/v1/auth/me",headers=intern).status_code==401
    assert client.get(endpoint,headers=admin).json()["total_interns"]==1


def test_rollback_on_schedule_failure(organization,monkeypatch):
    client,admin,email,code,password=organization
    root="/api/v1/admin"
    department=client.post(root+"/departments",headers=admin,json={"name":"Rollback "+code,"code":code}).json()
    duration=next(d for d in client.get(root+"/internship-durations",headers=admin).json() if d["code"]=="15_days")
    def fail(*args,**kwargs):
        from fastapi import HTTPException
        raise HTTPException(409,"Synthetic schedule failure.")
    monkeypatch.setattr("app.api.v1.interns.reconcile_schedule",fail)
    response=client.post(root+"/interns",headers=admin,json={"full_name":"Rollback Test","email":email,
        "department_id":department["id"],"duration_id":duration["id"],"joining_date":str(organization_today()),"password":password})
    assert response.status_code==409
    with get_session_factory()() as db:
        assert db.scalar(select(User.id).where(User.email==email)) is None
