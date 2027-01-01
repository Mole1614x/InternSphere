"""Smoke the fresh Docker installation through its public local reverse proxy."""
import json
import os
from datetime import date, timedelta
from secrets import token_urlsafe
from urllib.request import Request, urlopen
from urllib.error import HTTPError

BASE = "http://127.0.0.1:5173"


def call(path, token=None, body=None, expected=200):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer "+token
    req = Request(BASE+path, data=json.dumps(body).encode() if body is not None else None, headers=headers)
    try:
        with urlopen(req, timeout=15) as response:
            assert response.status == expected, (path, response.status)
            return json.load(response)
    except HTTPError as exc:
        assert exc.code == expected, (path, exc.code)
        return None


def login(email, initial):
    data = call("/api/v1/auth/login", body={"email":email,"password":initial})
    assert data["user"]["must_change_password"]
    token = data["access_token"]
    data = call("/api/v1/auth/change-password", token, {"current_password":initial,"new_password":token_urlsafe(32)})
    assert not data["user"]["must_change_password"]
    return data["access_token"],data["user"]


def main():
    with urlopen(BASE+"/",timeout=10) as response:
        assert b"InternSphere" in response.read()
    call("/ready")
    admin,_ = login("admin@intersphere.example.com",os.environ["DEMO_ADMIN_PASSWORD"])
    intern,user = login("intern@intersphere.example.com",os.environ["DEMO_INTERN_PASSWORD"])
    assert call("/api/v1/admin/interns",admin)["total"]==6
    call("/api/v1/admin/interns",intern,expected=403)
    schedules=call("/api/v1/intern/assessments",intern)
    assert [s["milestone_day"] for s in schedules]==[15,30,45,60]
    assert all(s["provider_mode"]=="demo" for s in schedules)
    assert call("/api/v1/intern/tasks",intern)["total"]==2
    deadline=(date.fromisoformat(user["intern_profile"]["as_of_date"])+timedelta(days=2)).isoformat()
    p=call("/api/v1/intern/projects",intern,{"title":"Smoke test","description":"Fictional Docker evaluator contribution","deadline":deadline},201)
    assert p["intern_user_id"]==user["id"]
    print("Docker smoke: reverse proxy, readiness, seed, onboarding, RBAC, tasks, assessment milestones and personal project passed.")


if __name__=="__main__":
    main()
