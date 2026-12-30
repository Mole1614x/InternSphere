"""Assessment ownership, idempotency, audit, and provider failure against PostgreSQL."""
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from types import SimpleNamespace
import pytest
from sqlalchemy import delete, select, func
from app.db.connection import get_session_factory
from app.models import (AssessmentSchedule, AssessmentAttempt, AssessmentResult, AssessmentHistory,
                         AssessmentException, InternProfile)
from app.services import meriton, assessments as svc
from test_tasks_postgresql import workspace

pytestmark=pytest.mark.skipif(os.getenv("RUN_DB_INTEGRATION")!="1",reason="disposable PostgreSQL required")
I="/api/v1/intern/assessments"
A="/api/v1/admin/assessments"

@pytest.fixture
def assessment(workspace,monkeypatch):
    c,a,i,o,ids,deps,today=workspace
    monkeypatch.setattr(meriton,"adapter",lambda:meriton.DemonstrationProvider())
    # Original fixture begins on day 11. Reconcile to day 21 before any attempt.
    r=c.patch("/api/v1/admin/interns/"+str(ids[0]),headers=a,json={"joining_date":str(today-timedelta(days=20))})
    assert r.status_code==200,r.text
    try:
        yield workspace
    finally:
        with get_session_factory()() as db:
            profiles=select(InternProfile.id).where(InternProfile.user_id.in_(ids))
            schedules=select(AssessmentSchedule.id).where(AssessmentSchedule.intern_profile_id.in_(profiles))
            attempts=select(AssessmentAttempt.id).where(AssessmentAttempt.schedule_id.in_(schedules))
            db.execute(delete(AssessmentHistory).where(AssessmentHistory.schedule_id.in_(schedules)))
            db.execute(delete(AssessmentException).where(AssessmentException.schedule_id.in_(schedules)))
            db.execute(delete(AssessmentResult).where(AssessmentResult.attempt_id.in_(attempts)))
            db.execute(delete(AssessmentAttempt).where(AssessmentAttempt.schedule_id.in_(schedules)))
            db.commit()

def ok(r):
    assert r.status_code==200,r.text
    return r.json()

def test_lifecycle_and_ownership(assessment):
    c,a,i,o,ids,deps,today=assessment
    rows=ok(c.get(I,headers=i));first,second=rows[:2];p=I+"/"+str(first["id"])
    assert first["status"]=="overdue" and second["status"]=="upcoming"
    assert c.get(p,headers=o).status_code==404
    assert c.post(p+"/launch",headers=o).status_code==404
    assert c.post(p+"/launch",headers=a).status_code==403
    assert c.post(I+"/"+str(second["id"])+"/launch",headers=i).status_code==409
    with ThreadPoolExecutor(max_workers=2) as pool:
        launches=list(pool.map(lambda _:ok(c.post(p+"/launch",headers=i)),range(2)))
    attempt=launches[0]["assessment"]["attempt"]
    assert attempt["id"]==launches[1]["assessment"]["attempt"]["id"]
    assert "external_attempt_reference" not in str(launches)
    assert c.post(p+"/sync",headers=i).status_code==409
    payload={"attempt_id":attempt["id"],"version":attempt["version"],"answers":[1,0,2]}
    assert c.post(p+"/demo-submit",headers=i,json={**payload,"score":100}).status_code==422
    submitted=ok(c.post(p+"/demo-submit",headers=i,json=payload))
    assert submitted["status"]=="submitted"
    assert ok(c.post(p+"/demo-submit",headers=i,json={**payload,"answers":[0,0,0]}))["status"]=="submitted"
    assert ok(c.post(p+"/sync",headers=i))["status"]=="evaluation_pending"
    result=ok(c.post(p+"/sync",headers=i))
    assert result["status"]=="completed" and result["attempt"]["result"]["percentage"]==100
    assert result["attempt"]["result"]["provider_mode"]=="demo"
    assert ok(c.post(p+"/sync",headers=i))["attempt"]["result"]["id"]==result["attempt"]["result"]["id"]
    detail=ok(c.get(p,headers=i))
    assert len(detail["attempts"])==1 and {"launched","submitted","evaluation_pending","completed"}<=set(h["action"] for h in detail["history"])
    personal=ok(c.get(I+"/dashboard",headers=i))
    assert personal["summary"]["completed"]==1 and personal["summary"]["average_percentage"]==100
    org=ok(c.get(A+"/dashboard",headers=a))
    assert org["summary"]["completed"]>=1 and org["summary"]["evaluated"]>=1
    assert ok(c.get(A,headers=a,params={"intern_user_id":ids[0],"evaluation_status":"evaluated"}))["total"]==1
    assert c.post(A+"/"+str(first["id"])+"/bypass",headers=a,json={"version":result["version"],"reason":"Already completed","confirmed":True}).status_code==409
    with get_session_factory()() as db:
        assert db.scalar(select(func.count()).select_from(AssessmentResult).where(AssessmentResult.attempt_id==attempt["id"]))==1

def test_exception_audit_and_provider_unavailable(assessment,monkeypatch):
    c,a,i,o,ids,deps,today=assessment
    first,second,*_=ok(c.get(I,headers=i))
    p=A+"/"+str(first["id"])
    payload={"version":first["version"],"reason":"Approved scheduling adjustment","scheduled_date":str(today+timedelta(days=1)),"confirmed":True}
    assert c.post(p+"/reschedule",headers=i,json=payload).status_code==403
    assert c.post(p+"/reschedule",headers=a,json={**payload,"confirmed":False}).status_code==422
    changed=ok(c.post(p+"/reschedule",headers=a,json=payload))
    assert changed["original_scheduled_date"]==first["original_scheduled_date"] and changed["scheduled_date"]==payload["scheduled_date"]
    assert c.post(p+"/reschedule",headers=a,json=payload).status_code==409
    bypass=ok(c.post(A+"/"+str(second["id"])+"/bypass",headers=a,json={"version":second["version"],"reason":"Approved exemption","confirmed":True}))
    assert bypass["status"]=="bypassed" and bypass["attempt"] is None
    summary=ok(c.get(I+"/dashboard",headers=i))["summary"]
    assert summary["applicable"]==3 and summary["completed"]==0 and summary["average_percentage"] is None
    h=ok(c.get(p,headers=a))["history"][0]
    assert h["action"]=="rescheduled" and h["reason"]==payload["reason"] and h["actor_id"]
    assert c.patch("/api/v1/admin/interns/"+str(ids[0]),headers=a,json={"joining_date":str(today-timedelta(days=19))}).status_code==409
    monkeypatch.setattr(meriton,"adapter",lambda:meriton.MeritonUnavailable())
    assert ok(c.get(I+"/dashboard",headers=i))["provider_mode"]=="unavailable"

def test_sync_failure_recovery(assessment,monkeypatch):
    c,a,i,o,ids,deps,today=assessment
    first=ok(c.get(I,headers=i))[0];p=I+"/"+str(first["id"])
    attempt=ok(c.post(p+"/launch",headers=i))["assessment"]["attempt"]
    ok(c.post(p+"/demo-submit",headers=i,json={"attempt_id":attempt["id"],"version":attempt["version"],"answers":[1,1,2]}))
    class Failed(meriton.DemonstrationProvider):
        def result(self,attempt): return {"external_attempt_reference":"wrong"}
    monkeypatch.setattr(meriton,"adapter",lambda:Failed())
    assert c.post(p+"/sync",headers=i).status_code==503
    detail=ok(c.get(p,headers=i))
    assert detail["attempt"]["sync_status"]=="failed" and detail["attempt"]["result"] is None
    assert ok(c.get(A,headers=a,params={"sync_status":"failed","intern_user_id":ids[0]}))["total"]==1
    monkeypatch.setattr(meriton,"adapter",lambda:meriton.DemonstrationProvider())
    ok(c.post(p+"/sync",headers=i))
    assert ok(c.post(p+"/sync",headers=i))["attempt"]["result"]["percentage"]==66.67
