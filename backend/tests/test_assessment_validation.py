from types import SimpleNamespace
import pytest
from app.services import meriton, assessments as svc

@pytest.mark.parametrize("value",[-1,"NaN","Infinity",True,10000000000,{}])
def test_invalid_score(value):
    with pytest.raises(meriton.ProviderError):svc.number(value)

def test_score_validation_and_destination():
    a=SimpleNamespace(external_attempt_reference="a",external_assessment_reference="s",provider_mode="demo")
    valid={"external_attempt_reference":"a","external_assessment_reference":"s","provider_result_id":"r","obtained_score":2,"maximum_score":3}
    assert str(svc.validated_result(a,valid)["percentage"])=="66.67"
    for change in [{"maximum_score":0},{"obtained_score":4},{"percentage":99},{"external_attempt_reference":"different"}]:
        with pytest.raises(meriton.ProviderError):svc.validated_result(a,{**valid,**change})
    for url in ["https://wrong.example","//other.example","javascript:alert(1)"]:
        with pytest.raises(meriton.ProviderError):meriton.validate_destination(url,"demo")

def test_provider_default_is_unavailable(monkeypatch):
    monkeypatch.setattr(meriton,"get_settings",lambda:SimpleNamespace(meriton_mode="demo",meriton_demo_enabled=False))
    assert meriton.adapter().mode=="unavailable"
    monkeypatch.setattr(meriton,"get_settings",lambda:SimpleNamespace(meriton_mode="real",meriton_demo_enabled=True))
    assert meriton.adapter().mode=="unavailable"

def test_demo_requires_isolated_database(monkeypatch):
    from app.core.config import Settings
    for env,host,db,mode in [
        ("production","localhost","intersphere_demo","unavailable"),
        ("test","remote.example","intersphere_ci","unavailable"),
        ("development","localhost","intersphere","unavailable"),
        ("test","127.0.0.1","intersphere_ci","demo")]:
        s=Settings(_env_file=None,app_env=env,postgres_host=host,postgres_db=db,meriton_mode="demo",meriton_demo_enabled=True)
        monkeypatch.setattr(meriton,"get_settings",lambda:s)
        assert meriton.adapter().mode==mode
    monkeypatch.setattr(meriton,"adapter",lambda:meriton.MeritonUnavailable())
    result=svc.summary([{"status":"completed","attempt":{"provider_mode":"demo","result":{"provider_mode":"demo","percentage":100}}}])
    assert result["completed"]==0 and result["demo_completions_excluded"]==1 and result["completion_percentage"]==0

def test_explicit_provider_and_partial_scoring(monkeypatch):
    from app.core.config import Settings
    monkeypatch.setattr(meriton,"get_settings",lambda:Settings(_env_file=None,app_env="production",assessment_provider="demo"))
    provider=meriton.adapter()
    assert isinstance(provider,meriton.DemoAssessmentProvider)
    questions=[{"id":0,"prompt":"Example?","options":["A","B"],"correct_index":1},{"id":1,"prompt":"Example 2?","options":["A","B"],"correct_index":0}]
    assert provider.evaluate(questions,[1,None])==1
    assert "correct_index" not in str(provider.questions(questions))
    for answers in [[1],[2,0],[True,0]]:
        with pytest.raises(meriton.ProviderError):provider.evaluate(questions,answers)
    monkeypatch.setattr(meriton,"get_settings",lambda:Settings(_env_file=None,assessment_provider="meriton"))
    assert isinstance(meriton.adapter(),meriton.MeritonAssessmentProvider)
    with pytest.raises(meriton.ProviderUnavailable):meriton.adapter().launch(1)


def test_assessment_timestamp_is_independent_of_database_timezone():
    from datetime import datetime,timezone,timedelta
    from app.services.assessments import utc_stamp
    instant=datetime(2027,1,1,12,0,tzinfo=timezone(timedelta(hours=5,minutes=30)))
    assert utc_stamp(instant).isoformat()=="2027-01-01T06:30:00+00:00"
    assert utc_stamp(None) is None
