from app.core.config import Settings
from app.services import project_storage as storage
from app.schemas.project import Draft
from pydantic import ValidationError
import pytest

@pytest.mark.parametrize("env,host,db,allowed",[
    ("production","localhost","intersphere_ci",False),
    ("test","remote.example","intersphere_ci",False),
    ("development","localhost","intersphere",False),
    ("test","localhost","intersphere_ci",True),
])
def test_local_store_isolation(monkeypatch,tmp_path,env,host,db,allowed):
    s=Settings(_env_file=None,app_env=env,postgres_host=host,postgres_db=db,
        project_storage="local",project_local_root=tmp_path,project_allow_isolated_unscanned=True)
    monkeypatch.setattr(storage,"get_settings",lambda:s)
    assert storage.configured()==allowed
    assert storage.access_status()==("isolated_unscanned" if allowed else "quarantined")

@pytest.mark.parametrize("url",["javascript:alert(1)","https://github.com.evil.invalid/a/b","https://a@github.com/a/b",
    "https://github.com/a/b?token=private","http://github.com/a/b","https://github.com/a/../b"])
def test_repository_link_validation(url):
    with pytest.raises(ValidationError):Draft(version=1,repository_url=url)

def test_supabase_configuration_requires_private_bucket(monkeypatch):
    class Response:
        def raise_for_status(self):pass
        def json(self):return {"public":True}
    class Client:
        def __init__(self,**kwargs):pass
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def get(self,*args,**kwargs):return Response()
    monkeypatch.setattr(storage.httpx,"Client",Client)
    with pytest.raises(ValueError):storage.SupabaseStorage("https://project.supabase.co","test-key","private-bucket")

@pytest.mark.parametrize("reply,expected",[
    (b"stream: OK\x00","cleared"),
    (b"stream: Eicar-Test-Signature FOUND\x00","rejected"),
    (b"stream: INSTREAM size limit exceeded. ERROR\x00","quarantined"),
    (b"stream: OK","quarantined"),
    (b"stream: OK\x00extra","quarantined"),
    (b"","quarantined"),
])
def test_clamd_protocol_and_fail_closed(monkeypatch,reply,expected):
    from io import BytesIO
    from struct import pack
    wire=[]
    class Socket:
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def settimeout(self,t):assert t>0
        def sendall(self,b):wire.append(b)
        def recv(self,n):
            return replies.pop(0) if replies else b""
    replies=[reply]
    monkeypatch.setattr(storage.socket,"getaddrinfo",lambda *a,**kw:[(2,1,6,"",("10.3.2.1",3310))])
    def connect(address,timeout):
        assert address == ("10.3.2.1",3310)
        return Socket()
    monkeypatch.setattr(storage.socket,"create_connection",connect)
    stream=BytesIO(b"synthetic file");stream.seek(5)
    assert storage.ClamdScanner("private-scanner",3310,2).scan(stream)==expected
    assert b"".join(wire)==b"zINSTREAM\x00"+pack("!I",14)+b"synthetic file"+b"\x00"*4
    assert stream.tell()==0

def test_scanner_unreachable_and_unverified_clearance(monkeypatch):
    from io import BytesIO
    from types import SimpleNamespace
    from datetime import datetime,timezone
    def offline(*args,**kwargs):raise OSError("offline")
    monkeypatch.setattr(storage.socket,"getaddrinfo",lambda *a,**kw:[(2,1,6,"",("10.3.2.1",3310))])
    monkeypatch.setattr(storage.socket,"create_connection",offline)
    monkeypatch.setattr(storage,"get_settings",lambda:Settings(_env_file=None,app_env="production",project_scanner="clamd",project_clamd_host="private"))
    scan=storage.scan_file(BytesIO(b"sample"))
    assert scan==dict(validation_status="quarantined",scan_engine="ClamAV",scanned_at=None)
    assert not storage.downloadable(SimpleNamespace(validation_status="cleared",scan_engine=None,scanned_at=None))
    assert storage.downloadable(SimpleNamespace(validation_status="cleared",scan_engine="ClamAV",scanned_at=datetime.now(timezone.utc)))
    assert not storage.downloadable(SimpleNamespace(validation_status="rejected",scan_engine="ClamAV",scanned_at=datetime.now(timezone.utc)))


@pytest.mark.parametrize("addresses", [
    ["8.8.8.8"], ["169.254.169.254"], ["100.64.0.1"],
    ["10.2.3.4", "1.1.1.1"], ["2001:4860:4860::8888"],
])
def test_scanner_refuses_public_or_mixed_dns(monkeypatch, addresses):
    from io import BytesIO
    monkeypatch.setattr(storage.socket, "getaddrinfo",
        lambda *a, **kw: [(2, 1, 6, "", (ip, 3310)) for ip in addresses])
    def no_connection(*a, **kw):
        pytest.fail("File data must not be transmitted to an untrusted address")
    monkeypatch.setattr(storage.socket, "create_connection", no_connection)
    assert storage.ClamdScanner("untrusted", 3310, 2).scan(BytesIO(b"sample")) == "quarantined"


def test_real_clamd_signature_fixture():
    """Run against an isolated actual ClamAV engine, never production."""
    import os
    from io import BytesIO
    if os.getenv("RUN_REAL_CLAMD_CI") != "1":
        pytest.skip("requires the dedicated loopback ClamAV CI fixture")
    scanner = storage.ClamdScanner("127.0.0.1", 3310, 15)
    assert scanner.scan(BytesIO(b"ordinary fictional clean project text")) == "cleared"
    assert scanner.scan(BytesIO(b"INTERN_SPHERE_QA_SIGNATURE_ONLY")) == "rejected"


def test_archive_rejects_case_colliding_member_paths():
    from io import BytesIO
    from types import SimpleNamespace
    import zipfile
    from fastapi import HTTPException
    raw=BytesIO()
    with zipfile.ZipFile(raw,"w") as z:
        z.writestr("Report.txt","first")
        z.writestr("report.txt","second")
    raw.seek(0)
    upload=SimpleNamespace(filename="collision.zip",content_type="application/zip",file=raw)
    with pytest.raises(HTTPException,match="unsafe archive"):
        storage.validate(upload,Settings(_env_file=None))
