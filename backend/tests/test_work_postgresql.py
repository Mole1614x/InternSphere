"""PostgreSQL API and concurrency coverage for work and attendance."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo
import pytest
from sqlalchemy import delete, select, func
from app.db.connection import get_session_factory
from app.models import Attendance, WorkPolicy, WorkSession, WorkBreak, WorkHistory
from app.services import work as svc
from test_tasks_postgresql import workspace  # real role/auth fixtures

INTERN = "/api/v1/intern/work"
ADMIN = "/api/v1/admin/work"


@pytest.fixture
def work(workspace, monkeypatch):
    c,a,i,o,ids,deps,today = workspace
    now = [datetime.combine(today, time(9), svc.zone()).astimezone(timezone.utc)]
    monkeypatch.setattr(svc, "clock", lambda: now[0])
    factory = get_session_factory()
    # Allow tests on any weekday without changing the default production policy.
    r = c.post(ADMIN+"/policy", headers=a, json={"target_minutes":480,"working_days":list(range(7)),"reason":"Test working weekdays"})
    assert r.status_code == 200, r.text
    try:
        yield workspace, now
    finally:
        with factory() as db:
            db.execute(delete(WorkHistory).where(WorkHistory.intern_user_id.in_(ids)))
            db.execute(delete(WorkBreak).where(WorkBreak.session_id.in_(select(WorkSession.id).where(WorkSession.intern_user_id.in_(ids)))))
            db.execute(delete(WorkSession).where(WorkSession.intern_user_id.in_(ids)))
            db.execute(delete(Attendance).where(Attendance.intern_user_id.in_(ids)))
            db.execute(delete(WorkPolicy).where(WorkPolicy.actor_id.is_not(None)))
            db.commit()


def post(c, h, action, state=None, request_id=None, **extra):
    payload = {"request_id":str(request_id or uuid4()), **extra}
    if state:
        payload.update(session_id=state["session"]["id"],version=state["session"]["version"])
    return c.post(INTERN+"/"+action,headers=h,json=payload)


def successful(response):
    assert response.status_code == 200, response.text
    return response.json()


def test_lifecycle_multiple_breaks_and_overtime(work):
    (c,a,i,o,ids,deps,today),now = work
    assert c.get(INTERN+"/current",headers=i).json()["status"]=="not_checked_in"
    key=uuid4()
    state=successful(post(c,i,"check-in",request_id=key))
    assert state["status"]=="active" and state["target_seconds"]==28800
    assert successful(post(c,i,"check-in",request_id=key))["session"]["id"]==state["session"]["id"]
    assert post(c,i,"check-in").status_code==409
    assert post(c,o,"take-break",state).status_code==409
    assert post(c,i,"resume",state).status_code==409
    now[0]+=timedelta(hours=3)
    state=successful(post(c,i,"take-break",state))
    assert state["productive_seconds"]==10800
    assert post(c,i,"take-break",state).status_code==409
    now[0]+=timedelta(minutes=30)
    assert c.get(INTERN+"/current",headers=i).json()["break_seconds"]==1800
    state=successful(post(c,i,"resume",state))
    now[0]+=timedelta(hours=3)
    state=successful(post(c,i,"take-break",state))
    now[0]+=timedelta(minutes=30)
    state=successful(post(c,i,"resume",state))
    now[0]+=timedelta(hours=3)
    final=successful(post(c,i,"check-out",state))
    assert (final["productive_seconds"],final["break_seconds"],final["overtime_seconds"],final["target_met"])==(32400,3600,3600,True)
    assert post(c,i,"check-out",state).status_code==409
    assert len(final["sessions"][0]["breaks"])==2 and final["status"]=="checked_out"
    assert c.get(INTERN+"/current",headers=i).json()["productive_seconds"]==32400
    assert c.get("/api/v1/intern/attendance",headers=i).json()["summary"]["present"]>=1
    detail=c.get(ADMIN+f"/records/{ids[0]}/{today}",headers=a).json()
    assert len(detail["history"])==6
    assert c.get(ADMIN+f"/records/{ids[0]}/{today}",headers=i).status_code==403


def test_same_day_and_checkout_from_break(work):
    (c,a,i,o,ids,deps,today),now=work
    state=successful(post(c,i,"check-in"))
    now[0]+=timedelta(minutes=30)
    state=successful(post(c,i,"take-break",state))
    now[0]+=timedelta(minutes=10)
    state=successful(post(c,i,"check-out",state))
    assert (state["productive_seconds"],state["break_seconds"])==(1800,600)
    state=successful(post(c,i,"check-in"))
    now[0]+=timedelta(minutes=30)
    state=successful(post(c,i,"check-out",state))
    assert state["productive_seconds"]==3600 and state["session_count"]==2
    assert post(c,i,"check-in",check_in="2000-01-01").status_code==422
    assert c.get(INTERN+"/current",headers=a).status_code==403


def test_midnight_cap_and_admin_close(work):
    (c,a,i,o,ids,deps,today),now=work
    now[0]=datetime.combine(today,time(23),svc.zone()).astimezone(timezone.utc)
    state=successful(post(c,i,"check-in"))
    now[0]+=timedelta(hours=2)
    current=c.get(INTERN+"/current",headers=i).json()
    assert current["requires_attention"] and current["productive_seconds"]==0
    assert current["session"]["productive_seconds"]==3600
    assert post(c,i,"take-break",state).status_code==409
    payload={"request_id":str(uuid4()),"session_id":state["session"]["id"],"version":state["session"]["version"],"reason":"Forgot to check out yesterday"}
    assert c.post(ADMIN+f"/{ids[0]}/force-close",headers=i,json=payload).status_code==403
    assert c.get(ADMIN+"/records",headers=a,params={"attention":True,"intern_user_id":ids[0]}).json()["total"]==1
    successful(c.post(ADMIN+f"/{ids[0]}/force-close",headers=a,json=payload))
    row=c.get(ADMIN+f"/records/{ids[0]}/{today}",headers=a).json()
    assert row["productive_seconds"]==3600 and row["history"][0]["action"]=="force_close"
    assert row["sessions"][0]["check_out"]==row["sessions"][0]["cutoff_at"]


def test_corrections_leave_and_policy_snapshot(work):
    (c,a,i,o,ids,deps,today),now=work
    path="/api/v1/admin/attendance"
    base={"request_id":str(uuid4()),"intern_user_id":ids[0],"attendance_date":str(today),"version":0,"status":"on_leave","reason":"Approved leave"}
    assert c.put(path,headers=i,json=base).status_code==403
    record=successful(c.put(path,headers=a,json=base))
    assert post(c,i,"check-in").status_code==409
    successful(c.put(path,headers=a,json={**base,"request_id":str(uuid4()),"status":"present","version":record["version"],"reason":"Leave cancelled"}))
    state=successful(post(c,i,"check-in"))
    successful(c.post(ADMIN+"/policy",headers=a,json={"target_minutes":360,"working_days":list(range(7)),"reason":"Shorter working day"}))
    assert c.get(INTERN+"/current",headers=i).json()["target_seconds"]==28800
    assert c.get(INTERN+"/current",headers=o).json()["target_seconds"]==21600
    now[0]+=timedelta(hours=1)
    final=successful(post(c,i,"check-out",state))
    patch={"request_id":str(uuid4()),"intern_user_id":ids[0],"attendance_date":str(today),"version":final["version"],"productive_seconds":5400,"break_seconds":300,"reason":"Approved correction for missed work"}
    assert c.put(ADMIN+"/hours",headers=i,json=patch).status_code==403
    row=successful(c.put(ADMIN+"/hours",headers=a,json=patch))
    assert row["raw_productive_seconds"]==3600 and row["productive_seconds"]==5400
    assert successful(c.put(ADMIN+"/hours",headers=a,json=patch))["productive_seconds"]==5400
    detail=c.get(ADMIN+f"/records/{ids[0]}/{today}",headers=a).json()
    assert detail["history"][0]["changes"]["before"]["productive_seconds"]==3600
    assert post(c,i,"check-in").status_code==409
    future={**base,"request_id":str(uuid4()),"attendance_date":str(today+timedelta(days=1)),"status":"absent"}
    assert c.put(path,headers=a,json=future).status_code==409
    assert c.get(ADMIN+"/records",headers=a,params={"intern_user_id":ids[0],"target_met":False}).json()["total"]==1


def test_concurrent_checkin_and_request_id_reuse(work):
    (c,a,i,o,ids,deps,today),now=work
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes=list(pool.map(lambda _:post(c,i,"check-in").status_code,range(2)))
    assert sorted(outcomes)==[200,409]
    with get_session_factory()() as db:
        assert db.scalar(select(func.count()).select_from(WorkSession).where(WorkSession.intern_user_id==ids[0]))==1
    state=c.get(INTERN+"/current",headers=i).json()
    key=uuid4()
    first=successful(post(c,i,"take-break",state,request_id=key))
    successful(post(c,i,"take-break",state,request_id=key))
    assert post(c,i,"resume",first,request_id=key).status_code==409
    assert len(c.get(INTERN+"/current",headers=i).json()["session"]["breaks"])==1


def test_eligibility_calendar_and_filters(work):
    (c,a,i,o,ids,deps,today),now=work
    nonworking=[(today.weekday()+1)%7]
    successful(c.post(ADMIN+"/policy",headers=a,json={"target_minutes":480,"working_days":nonworking,"reason":"Nonworking test day"}))
    assert post(c,i,"check-in").status_code==409
    assert c.get(INTERN+"/current",headers=i).json()["attendance_status"]=="non_working"
    upcoming=today+timedelta(days=100)
    now[0]+=timedelta(days=100)
    assert post(c,i,"check-in").status_code==409
    cal=c.get("/api/v1/intern/attendance",headers=i,params={"month":str(upcoming)}).json()
    assert cal["summary"]["absent"]==0
    assert c.get(ADMIN+"/records",headers=a,params={"start":str(today-timedelta(days=40))}).status_code==422
