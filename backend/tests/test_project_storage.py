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
