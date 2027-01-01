"""Full role-scoped project lifecycle, file persistence and race tests."""
import os
from datetime import timedelta
from concurrent.futures import ThreadPoolExecutor
import pytest
from sqlalchemy import delete, select
from app.core.config import get_settings
from app.db.connection import get_session_factory
from app.models import (Project, ProjectAssignment, ProjectSubmission, ProjectFile,
                        ProjectReview, ProjectHistory, ProjectStorageCleanup)
from app.services import project_storage as storage
from test_tasks_postgresql import workspace

pytestmark=pytest.mark.skipif(os.getenv("RUN_DB_INTEGRATION")!="1",reason="disposable PostgreSQL required")
A="/api/v1/admin/projects";I="/api/v1/intern/projects"

@pytest.fixture
def projects(workspace,tmp_path,monkeypatch):
    s=get_settings()
    for k,v in dict(app_env="test",project_storage="local",project_local_root=tmp_path,
                    project_allow_isolated_unscanned=True,project_max_file_bytes=2048,
                    project_max_total_bytes=4096,project_max_files=3).items():monkeypatch.setattr(s,k,v)
    yield workspace
    _,_,_,_,ids,deps,_=workspace
    with get_session_factory()() as db:
        p=select(Project.id).where(Project.department_id.in_(deps))
        a=select(ProjectAssignment.id).where(ProjectAssignment.project_id.in_(p))
        sub=select(ProjectSubmission.id).where(ProjectSubmission.assignment_id.in_(a))
        db.execute(delete(ProjectHistory).where(ProjectHistory.project_id.in_(p)))
        db.execute(delete(ProjectReview).where(ProjectReview.submission_id.in_(sub)))
        db.execute(delete(ProjectFile).where(ProjectFile.submission_id.in_(sub)))
        db.execute(delete(ProjectSubmission).where(ProjectSubmission.assignment_id.in_(a)))
        db.execute(delete(ProjectAssignment).where(ProjectAssignment.id.in_(a)))
        db.execute(delete(Project).where(Project.id.in_(p)))
        db.execute(delete(ProjectStorageCleanup))
        db.commit()

def ok(r,code=200):
    assert r.status_code==code,r.text
    return r.json()

def create(w,**kw):
    c,a,_,_,ids,deps,today=w
    body=dict(title="Model study",description="Build original model",objectives="Evaluate",instructions="Use test data",deliverables="Source",department_id=deps[0],available_on=str(today),deadline=str(today+timedelta(days=5)))|kw
    return ok(c.post(A,headers=a,json=body),201)

def assigned(w):
    c,a,i,o,ids,deps,today=w
    p=create(w)
    r=ok(c.post(f'{A}/{p["id"]}/allocate',headers=a,json={"version":p["version"],"intern_user_ids":[ids[0]]}))
    assert r["added"]==1
    item=ok(c.get(I,headers=i))["items"][0]
    return p,item

def drafts(w,item):
    c,a,i,o,ids,deps,today=w
    path=f'{I}/assignments/{item["id"]}'
    d=ok(c.post(path+"/draft",headers=i,json={"version":item["version"],"description":"Initial work","note":"First version"}))
    return path,d

def up(c,i,path,d,filename="result.txt",data=b"hello",content_type="text/plain"):
    return c.post(path+f'/submissions/{d["current"]["id"]}/files',headers=i,
                  data={"version":str(d["version"])},files={"file":(filename,data,content_type)})

def submit(c,i,path,d):
    return c.post(path+"/submit",headers=i,json={"version":d["version"],"submission_id":d["current"]["id"],"confirm":True})

def review(c,a,path,d,decision,feedback=""):
    return c.post(path+"/review",headers=a,json={"version":d["version"],"submission_id":d["current"]["id"],"confirm":True,"decision":decision,"feedback":feedback})

def test_create_allocate_edit_archive(projects):
    c,a,i,o,ids,deps,today=projects
    assert c.get(A).status_code==401
    assert c.get(A,headers=i).status_code==403
    assert c.get(I,headers=a).status_code==403
    p=create(projects)
    path=f'{A}/{p["id"]}'
    assert c.post(path+"/allocate",headers=a,json={"version":1,"intern_user_ids":[ids[1]]}).status_code==422
    assert c.post(path+"/allocate",headers=a,json={"version":1,"all_department":True}).status_code==422
    r=ok(c.post(path+"/allocate",headers=a,json={"version":1,"all_department":True,"confirm":True}))
    assert r["added"]==1
    p=r["project"]
    assert ok(c.post(path+"/allocate",headers=a,json={"version":p["version"],"intern_user_ids":[ids[0]]}))["added"]==0
    date=str(today+timedelta(days=8))
    assert c.patch(path,headers=a,json={"version":p["version"],"deadline":date}).status_code==422
    p=ok(c.patch(path,headers=a,json={"version":p["version"],"deadline":date,"reason":"Need more time","confirm":True,"title":"Revised model"}))
    item=ok(c.get(I,headers=i))["items"][0];assert item["deadline"]==date
    assert item["original_deadline"]!=date
    archived=ok(c.post(path+"/archive",headers=a,json={"version":p["version"],"reason":"Project closed","confirm":True}))
    assert archived["status"]=="archived"
    assert c.post(f'{I}/assignments/{item["id"]}/draft',headers=i,json={"version":item["version"]}).status_code==409
    assert ok(c.get(I+"/dashboard",headers=i))["summary"]["total"]==0

def test_complete_file_revision_approval(projects):
    c,a,i,o,ids,deps,today=projects
    p,item=assigned(projects);path,d=drafts(projects,item);admin=path.replace("/intern/","/admin/")
    assert c.get(path,headers=o).status_code==404
    assert c.get(I,headers=o).json()["total"]==0
    assert c.post(path+"/submit",headers=i,json={"version":d["version"],"submission_id":d["current"]["id"],"confirm":True}).status_code==422
    d=ok(up(c,i,path,d));first=d["current"]["files"][0];fid=first["id"]
    assert first["downloadable"] and "storage_key" not in first
    assert c.get(path+f"/files/{fid}",headers=o).status_code==404
    assert c.get(admin+f"/files/{fid}",headers=a).status_code==404
    assert c.get(admin+f"/files/{fid}/preview",headers=a).status_code==404
    assert c.get(path+f"/files/{fid}/preview",headers=o).status_code==404
    preview=c.get(path+f"/files/{fid}/preview",headers=i)
    assert preview.content==b"hello" and preview.headers["content-type"].startswith("text/plain")
    assert preview.headers["x-content-type-options"]=="nosniff" and "no-store" in preview.headers["cache-control"]
    rr=c.get(path+f"/files/{fid}",headers=i);assert rr.content==b"hello" and rr.headers["content-disposition"].startswith("attachment")
    assert up(c,i,path,d).status_code==409
    d=ok(submit(c,i,path,d));assert d["status"]=="submitted"
    assert c.get(admin+f"/files/{fid}",headers=a).content==b"hello"
    assert c.get(admin+f"/files/{fid}/preview",headers=a).content==b"hello"
    assert c.post(path+"/draft",headers=i,json={"version":d["version"]}).status_code==409
    assert c.post(admin+"/review",headers=i,json={"version":d["version"],"submission_id":d["current"]["id"],"confirm":True,"decision":"approved"}).status_code==403
    d=ok(review(c,a,admin,d,"under_review"))
    assert review(c,a,admin,d,"revision_required","").status_code==422
    d=ok(review(c,a,admin,d,"revision_required","Improve the findings"))
    v1=d["current"]
    d=ok(c.post(path+"/draft",headers=i,json={"version":d["version"],"note":"Correction"}))
    assert d["current"]["number"]==2
    d=ok(up(c,i,path,d,"v2.txt",b"corrected"))
    d=ok(submit(c,i,path,d))
    assert len(d["submissions"])==2
    assert d["submissions"][1]["reviews"][-1]["feedback"]=="Improve the findings"
    d=ok(review(c,a,admin,d,"approved","Good work"))
    assert d["status"]=="approved" and d["completed_at"]
    assert review(c,a,admin,d,"approved").status_code==409
    assert c.post(path+"/draft",headers=i,json={"version":d["version"]}).status_code==409
    assert c.get(path+f"/files/{fid}",headers=i).content==b"hello"
    snap=ok(c.get(I+"/dashboard",headers=i));assert snap["summary"]["approved"]==1 and snap["summary"]["pending_reviews"]==0
    assert any(e["action"]=="approved" for e in snap["events"])
    assert ok(c.get(A+"/assignments",headers=a,params={"project_id":p["id"],"status":"approved"}))["total"]==1

def test_validation_failure_and_cleanup(projects,monkeypatch):
    c,a,i,o,ids,deps,today=projects
    p,item=assigned(projects);path,d=drafts(projects,item)
    for n,data,ct,status in [("../evil.txt",b"x","text/plain",422),("bad.exe",b"x","application/octet-stream",422),
            ("fake.pdf",b"not pdf","application/pdf",422),("blank.txt",b"","text/plain",422),
            ("big.txt",b"x"*2049,"text/plain",413),("fake.zip",b"zip","application/zip",422)]:
        assert up(c,i,path,d,n,data,ct).status_code==status
    original=storage.LocalStorage.put
    def broken(self,key,stream,size):
        original(self,key,stream,size);raise OSError("simulated interruption")
    monkeypatch.setattr(storage.LocalStorage,"put",broken)
    assert up(c,i,path,d).status_code==503
    assert ok(c.get(path,headers=i))["current"]["files"]==[]
    assert not list(get_settings().project_local_root.glob("projects/*"))
    monkeypatch.setattr(storage.LocalStorage,"put",original)
    d=ok(up(c,i,path,d))
    f=d["current"]["files"][0]
    d=ok(c.delete(path+f'/submissions/{d["current"]["id"]}/files/{f["id"]}',headers=i,params={"version":d["version"]}))
    assert not d["current"]["files"]
    assert not list(get_settings().project_local_root.glob("projects/*"))

def test_conflicting_commands_and_quarantine(projects,monkeypatch):
    c,a,i,o,ids,deps,today=projects
    _,item=assigned(projects);path,d=drafts(projects,item);admin=path.replace("/intern/","/admin/")
    monkeypatch.setattr(get_settings(),"project_allow_isolated_unscanned",False)
    d=ok(up(c,i,path,d));f=d["current"]["files"][0]
    assert f["validation_status"]=="quarantined"
    assert c.get(path+f'/files/{f["id"]}',headers=i).status_code==423
    assert c.get(path+f'/files/{f["id"]}/preview',headers=i).status_code==423
    with ThreadPoolExecutor(max_workers=2) as pool:
        res=list(pool.map(lambda _:submit(c,i,path,d),range(2)))
    assert sorted(r.status_code for r in res)==[200,409]
    d=next(r.json() for r in res if r.status_code==200)
    assert review(c,a,admin,d,"approved").status_code==409
    with ThreadPoolExecutor(max_workers=2) as pool:
        res=list(pool.map(lambda _:review(c,a,admin,d,"revision_required","Correct attachment"),range(2)))
    assert sorted(r.status_code for r in res)==[200,409]
    assert len(ok(c.get(admin,headers=a))["current"]["reviews"])==1

def test_authorized_rescan_preserves_quarantine_and_audits(projects,monkeypatch):
    c,a,i,o,ids,deps,today=projects
    _,item=assigned(projects);path,d=drafts(projects,item);admin=path.replace("/intern/","/admin/")
    monkeypatch.setattr(get_settings(),"project_allow_isolated_unscanned",False)
    d=ok(up(c,i,path,d));fid=d["current"]["files"][0]["id"]
    d=ok(submit(c,i,path,d))
    url=admin+f"/files/{fid}/rescan"
    assert c.post(url,headers=i,json={"version":d["version"]}).status_code==403
    assert c.post(url,headers=a,json={"version":d["version"]}).status_code==503
    monkeypatch.setattr(storage,"scanner_configured",lambda:True)
    monkeypatch.setattr(storage,"scan_file",lambda stream:dict(validation_status="quarantined",scan_engine="ClamAV",scanned_at=None))
    d=ok(c.post(url,headers=a,json={"version":d["version"]}))
    assert d["current"]["files"][0]["validation_status"]=="quarantined"
    assert any(h["action"]=="file_rescanned" for h in d["history"])
    assert c.get(admin+f"/files/{fid}/preview",headers=a).status_code==423


def test_personal_project_submission_and_scope(projects):
    c,a,i,o,ids,deps,today=projects
    body={"title":"Personal prototype","description":"An original internship contribution","deadline":str(today+timedelta(days=3))}
    assert c.post(I,headers=a,json=body).status_code==403
    assert c.post(I,headers=i,json=body|{"department_id":deps[1]}).status_code==422
    item=ok(c.post(I,headers=i,json=body),201)
    assert item["project"]["title"]==body["title"] and item["project"]["department_id"]==deps[0]
    assert c.post(I,headers=i,json=body).status_code==409
    assert c.get(I+f'/assignments/{item["id"]}',headers=o).status_code==404
    p=ok(c.get(A+f'/{item["project_id"]}',headers=a))
    assert p["personal"] and p["assignment_count"]==1
    denied=c.post(A+f'/{p["id"]}/allocate',headers=a,json={"version":p["version"],"intern_user_ids":[ids[1]]})
    assert denied.status_code==422 and denied.json()["detail"]=="Personal projects cannot be allocated to other interns."
    path,d=drafts(projects,item)
    d=ok(up(c,i,path,d))
    assert ok(submit(c,i,path,d))["status"]=="submitted"


def format_samples():
    from io import BytesIO
    import zipfile
    for ext in sorted(storage.TEXT):
        data=b'{"cells":[]}' if ext==".ipynb" else b'{"sample":true}' if ext==".json" else b"synthetic contribution"
        yield "sample"+ext,data
    for ext,member in {".zip":"sample.txt",**storage.OFFICE}.items():
        out=BytesIO()
        with zipfile.ZipFile(out,"w") as z:
            z.writestr(member,"<document/>")
            if ext!=".zip":z.writestr("[Content_Types].xml","<Types/>")
        yield "sample"+ext,out.getvalue()
    from PIL import Image
    for ext,kind in ((".png","PNG"),(".jpg","JPEG"),(".jpeg","JPEG")):
        out=BytesIO();Image.new("RGB",(2,2),"teal").save(out,kind);yield "sample"+ext,out.getvalue()
    from reportlab.pdfgen import canvas
    out=BytesIO();pdf=canvas.Canvas(out);pdf.drawString(30,30,"Demo");pdf.save()
    yield "sample.pdf",out.getvalue()
    from pathlib import Path
    for ext in (".mp4",".webm"):
        yield "sample"+ext,(Path(__file__).parent/"fixtures"/("demo"+ext)).read_bytes()



@pytest.mark.parametrize("filename,data",list(format_samples()),ids=[x[0] for x in format_samples()])
def test_supported_format_api_round_trip(projects,monkeypatch,filename,data):
    from pathlib import Path
    c,a,i,o,ids,deps,today=projects;_,item=assigned(projects);path,d=drafts(projects,item)
    ext=Path(filename).suffix
    d=ok(up(c,i,path,d,filename,data,storage.TYPES[ext]))
    fid=d["current"]["files"][0]["id"];url=path+f"/files/{fid}"
    assert c.get(url,headers=i).content==data
    assert c.get(url,headers=o).status_code==404
    preview=c.get(url+"/preview",headers=i)
    assert preview.status_code==(415 if ext in storage.OFFICE or ext==".zip" else 200)
    ok(submit(c,i,path,d))
    assert c.get(url.replace("/intern/","/admin/"),headers=a).content==data
