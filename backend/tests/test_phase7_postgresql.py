"""Phase 7: measured analytics, durable notification scope and atomic bulk writes."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import BytesIO
from uuid import uuid4
import pytest
from sqlalchemy import delete,select
from fastapi.testclient import TestClient
from app.main import app
from app.db.connection import get_session_factory
from app.models import BulkTaskOperation,Notification,NotificationPreference,InternProfile,User
from app.services.analytics import attendance_metrics,assessment_metrics,project_metrics
from app.services.reports import safe
from test_tasks_postgresql import workspace,create,pytestmark

@pytest.fixture
def phase7(workspace):
    try: yield workspace
    finally:
        c,a,i,o,ids,deps,today=workspace
        with get_session_factory()() as db:
            db.execute(delete(Notification).where(Notification.recipient_id.in_(ids)))
            db.execute(delete(NotificationPreference).where(NotificationPreference.user_id.in_(ids)))
            db.execute(delete(BulkTaskOperation).where(BulkTaskOperation.department_id.in_(deps)))
            db.commit()

def test_analytics_scope_and_reports(phase7):
    c,a,i,o,ids,deps,today=phase7
    t=create(phase7,title="=HYPERLINK(fake)")
    assert c.patch(f"/api/v1/intern/tasks/{t['id']}/status",headers=i,json={"version":1,"status":"completed"}).status_code==200
    params={"start":str(today-timedelta(days=2)),"end":str(today)}
    r=c.get("/api/v1/intern/analytics",headers=i,params=params);assert r.status_code==200,r.text
    d=r.json();assert d["summary"]["tasks"]["completed"]==1
    assert d["summary"]["attendance"]["absent"]==0
    assert all(p["id"]==ids[0] for p in d["profiles"])
    assert c.get("/api/v1/admin/analytics",headers=i).status_code==403
    assert c.get("/api/v1/intern/analytics").status_code==401
    assert c.get("/api/v1/intern/analytics",headers=o,params={**params,"intern_user_id":ids[0]}).json()["summary"]["tasks"]["total"]==0
    assert c.get("/api/v1/admin/analytics",headers=a,params={**params,"department_id":deps[0]}).json()["summary"]["tasks"]["completed"]==1
    assert c.get("/api/v1/intern/analytics",headers=i,params={"start":str(today-timedelta(days=93)),"end":str(today)}).status_code==422
    # Compact initial payload and category pagination must preserve exact totals and RBAC.
    full=c.get("/api/v1/admin/analytics",headers=a,params={**params,"department_id":deps[0]}).json()
    compact=c.get("/api/v1/admin/analytics",headers=a,params={**params,"department_id":deps[0],"record_page_size":1}).json()
    assert compact["summary"]==full["summary"] and compact["trends"]==full["trends"]
    for key,rows in full["records"].items():
        assert compact["record_totals"][key]==len(rows)
        assert compact["records"][key]==rows[:1]
        page=c.get("/api/v1/admin/analytics",headers=a,params={**params,"department_id":deps[0],"record_page_size":1,"record_kind":key,"record_page":2}).json()
        assert page["items"]==rows[1:2] and page["total"]==len(rows)
    page_params={**params,"record_page_size":1,"record_kind":"attendance","record_page":1}
    assert c.get("/api/v1/admin/analytics",headers=i,params=page_params).status_code==403
    assert c.get("/api/v1/intern/analytics",headers=i,params={**page_params,"intern_user_id":ids[1]}).json()["items"][0]["intern_user_id"]==ids[0]
    assert c.get("/api/v1/admin/analytics",headers=a,params={"record_kind":"attendance"}).status_code==422
    assert c.get("/api/v1/admin/analytics",headers=a,params={"record_page_size":101}).status_code==422
    for fmt in ("csv","xlsx","pdf"):
        resp=c.get("/api/v1/intern/analytics/report",headers=i,params={**params,"kind":"tasks","format":fmt})
        assert resp.status_code==200,resp.text[:500];assert resp.headers["cache-control"]=="no-store"
        if fmt=="csv":assert "'=HYPERLINK(fake)" in resp.content.decode("utf-8-sig")
        if fmt=="xlsx":
            from openpyxl import load_workbook
            wb=load_workbook(BytesIO(resp.content));assert wb["Records"]["B2"].data_type=="s";assert "Summary" in wb.sheetnames
        if fmt=="pdf":assert resp.content.startswith(b"%PDF")
    assert c.get("/api/v1/intern/analytics/report",headers=i,params={"kind":"department"}).status_code==403

def test_notifications_idempotency_and_recipient(phase7):
    c,a,i,o,ids,deps,today=phase7
    create(phase7)
    root="/api/v1/notifications"
    r=c.get(root,headers=i);assert r.status_code==200,r.text
    items=r.json()["items"];n=next(x for x in items if x["title"]=="New task assigned")
    repeat=c.get(root,headers=i);assert repeat.status_code==200,repeat.text
    assert len([x for x in repeat.json()["items"] if x["event_key"]==n["event_key"]])==1
    assert c.post(f"{root}/{n['id']}/read",headers=o).status_code==404
    assert c.post(f"{root}/{n['id']}/read",headers=i).json()["read_at"]
    assert c.post(root+"/read-all",headers=i).status_code==200
    assert c.get(root,headers=i).json()["unread_count"]==0
    assert c.put(root+"/preferences/tasks",headers=i,json={"reminders_enabled":False}).status_code==200
    assert next(p for p in c.get(root+"/preferences",headers=i).json()["items"] if p["category"]=="tasks")["reminders_enabled"] is False
    assert c.get(root).status_code==401

def test_bulk_atomic_replay_and_conflict(phase7):
    c,a,i,o,ids,deps,today=phase7
    root="/api/v1/admin/task-batches"
    payload={"request_id":str(uuid4()),"department_id":deps[0],"intern_user_ids":ids,"title":"Shared exercise","description":"Complete the exercise","scheduled_date":str(today),"due_date":str(today),"period":"morning","priority":"medium","confirm":True}
    assert c.post(root,headers=i,json=payload).status_code==403
    assert c.post(root,headers=a,json=payload).status_code in (404,422)
    assert c.get("/api/v1/intern/tasks",headers=i).json()["total"]==0
    with get_session_factory()() as db:
        db.scalar(select(InternProfile).where(InternProfile.user_id==ids[1])).department_id=deps[0];db.commit()
    def call(_):
        with TestClient(app) as client:return client.post(root,headers=a,json=payload)
    with ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(call,range(2)))
    assert all(r.status_code==200 for r in results),[r.text for r in results]
    receipt=results[0].json();assert receipt==results[1].json();assert receipt["affected"]==2
    assert c.get("/api/v1/intern/tasks",headers=i).json()["total"]==1
    assert c.post(root,headers=a,json={**payload,"title":"different"}).status_code==409
    targets=[{"id":id,"version":1} for id in receipt["task_ids"]]
    modify={"request_id":str(uuid4()),"department_id":deps[0],"tasks":targets,"operation":"cancel","reason":"Cancelled by administrator","confirm":True}
    invalid={**modify,"tasks":[targets[0],{**targets[1],"version":9}]}
    assert c.post(root+"/modify",headers=a,json=invalid).status_code==409
    assert c.get("/api/v1/admin/tasks/"+str(targets[0]["id"]),headers=a).json()["status"]=="not_started"
    response=c.post(root+"/modify",headers=a,json=modify);assert response.status_code==200,response.text
    assert response.json()["affected"]==2

def test_metric_edge_cases():
    base={"working_day":True,"id":1,"productive_seconds":3600,"break_seconds":0,"target_seconds":28800,"target_met":False,"requires_attention":False}
    rows=[base|{"attendance_status":s} for s in ("present","absent","unmarked","on_leave","future")]
    m=attendance_metrics(rows);assert m["attendance_percentage"] is None and m["resolved_attendance_percentage"]==50 and m["attendance_coverage"]==66.67 and m["missing"]==1
    assert attendance_metrics([])["attendance_percentage"] is None
    a=assessment_metrics([{"status":"bypassed","score":None,"provider_failed":False,"demo_excluded":False},{"status":"completed","score":None,"provider_failed":False,"demo_excluded":False}])
    assert a["completion_percentage"]==100 and a["average_percentage"] is None
    p=project_metrics([{"status":"approved","submitted_versions":3,"overdue":False}]);assert p["approved"]==1 and p["completion_percentage"]==100
    assert safe(" =SUM(A1:A2)").startswith("'")


def test_all_client_analytics_filter_dimensions(phase7):
    c,a,i,o,ids,deps,today=phase7
    task=create(phase7,title="Filter verification")
    duration=next(d["id"] for d in c.get("/api/v1/admin/internship-durations",headers=a).json() if d["code"]=="60_days")
    base={"start":str(today),"end":str(today+timedelta(days=15)),"department_id":deps[0],"intern_user_id":ids[0]}
    url="/api/v1/admin/analytics"
    def request(**params):
        response=c.get(url,headers=a,params=base|params)
        assert response.status_code==200,response.text
        return response.json()
    unfiltered=request()
    assert [p["id"] for p in unfiltered["profiles"]]==[ids[0]]
    assert any(t["id"]==task["id"] for t in unfiltered["records"]["tasks"])
    assert request(duration_id=duration)["profiles"]==unfiltered["profiles"]
    assert not request(department_id=deps[1])["profiles"]
    assert not request(intern_user_id=ids[1])["profiles"]
    assert request(task_status="not_started")["summary"]["tasks"]["total"]==1
    assert request(task_status="completed")["summary"]["tasks"]["total"]==0
    combined=request(duration_id=duration,attendance_status="unmarked",task_status="not_started",assessment_status="upcoming",project_status="approved")
    for key,expected in (("attendance","unmarked"),("tasks","not_started"),("assessments","upcoming"),("projects","approved")):
        for row in combined["records"][key]:
            assert row.get("attendance_status",row.get("status"))==expected
    assert len(combined["records"]["tasks"])==1 and len(combined["records"]["assessments"])==1
    assert not combined["records"]["projects"]
    assert not request(start=str(today+timedelta(days=1)))["records"]["tasks"]
