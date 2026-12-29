"""Real PostgreSQL API tests; only run against a disposable migrated database."""
import os
from datetime import date, datetime
from secrets import token_urlsafe
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app.core.config import Settings, get_settings
from app.core.rate_limit import login_limiter
from app.core.security import hash_password, verify_password
from app.db.connection import get_session_factory
from app.main import app
from app.models import Department, InternProfile, InternshipDuration, Role, User
from app.schemas.auth import AdminCreateRequest
from app.services.auth import DuplicateAccountError, create_admin

pytestmark = pytest.mark.skipif(os.getenv("RUN_DB_INTEGRATION") != "1",
                               reason="requires real migrated PostgreSQL")
INITIAL = "initial-test-only-password"
CHANGED = "changed-test-only-password"
RESET = "reset-test-only-password"


@pytest.fixture
def accounts():
    factory = get_session_factory()
    suffix = uuid4().hex
    admin_email, intern_email = f"admin-{suffix}@example.com", f"intern-{suffix}@example.com"
    ids: list[int] = []
    settings = Settings(_env_file=None, jwt_secret_key=token_urlsafe(48), auth_cookie_secure=False)
    app.dependency_overrides[get_settings] = lambda: settings
    login_limiter.clear()
    try:
        with factory() as db:
            admin = create_admin(db, AdminCreateRequest(
                email=admin_email, full_name="Synthetic Administrator", password=INITIAL
            ))
            ids.append(admin.id)
            intern_role = db.scalar(select(Role).where(Role.code == "intern"))
            dept = db.scalar(select(Department).where(Department.code == "artificial_intelligence"))
            duration = db.scalar(select(InternshipDuration).where(InternshipDuration.code == "60_days"))
            intern = User(role_id=intern_role.id, email=intern_email, full_name="Synthetic Intern",
                          password_hash=hash_password(INITIAL), is_active=True, must_change_password=True)
            db.add(intern)
            db.flush()
            ids.append(intern.id)
            db.add(InternProfile(user_id=intern.id, department_id=dept.id, duration_id=duration.id,
                                 joining_date=date(2026, 1, 1), end_date=date(2026, 3, 1)))
            db.commit()
        with TestClient(app) as client:
            yield client, admin_email, intern_email, ids[0], ids[1]
    finally:
        app.dependency_overrides.clear()
        login_limiter.clear()
        if ids:
            with factory() as db:
                db.execute(delete(InternProfile).where(InternProfile.user_id.in_(ids)))
                db.execute(delete(User).where(User.id.in_(ids)))
                db.commit()


def login(client, email, password=INITIAL):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def bearer(response):
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def change(client, headers, old=INITIAL, new=CHANGED):
    return client.post("/api/v1/auth/change-password", headers=headers,
                       json={"current_password": old, "new_password": new})


def test_admin_bootstrap_and_login_with_role_summary(accounts):
    client, admin_email, intern_email, admin_id, intern_id = accounts
    auth = login(client, " " + admin_email.upper() + " ")
    headers = bearer(auth)
    assert auth.json()["user"]["role"] == "admin"
    assert auth.json()["user"]["must_change_password"] is False
    assert auth.json()["expires_in"] == 1800
    assert auth.headers["cache-control"] == "no-store"
    assert "password_hash" not in auth.text and INITIAL not in auth.text
    assert client.get("/api/v1/auth/me", headers=headers).json()["id"] == admin_id
    summary = client.get("/api/v1/admin/summary", headers=headers)
    assert summary.status_code == 200
    result = summary.json()
    assert result["active_interns"] >= 1
    assert result["total_interns"] == result["active_interns"] + result["inactive_interns"]
    assert datetime.fromisoformat(result["as_of"]).tzinfo is not None
    departments = {d["code"]: d for d in result["departments"]}
    assert len(departments) >= 6
    ai = departments["artificial_intelligence"]
    assert ai["active_interns"] >= 1
    assert ai["total_interns"] >= ai["active_interns"]
    assert all(0 <= d["active_interns"] <= d["total_interns"] for d in departments.values())
    assert all("email" not in d and "password_hash" not in d for d in departments.values())
    assert client.get("/api/v1/admin/summary").status_code == 401
    # Deactivation must change the account count, never imply attendance status.
    with get_session_factory()() as db:
        db.get(User, intern_id).is_active = False
        db.commit()
    changed = client.get("/api/v1/admin/summary", headers=headers).json()
    assert changed["active_interns"] == result["active_interns"] - 1
    ai_changed = next(d for d in changed["departments"] if d["code"] == "artificial_intelligence")
    assert ai_changed["active_interns"] == ai["active_interns"] - 1
    assert ai_changed["total_interns"] == ai["total_interns"]
    assert client.get("/api/v1/intern/profile", headers=headers).status_code == 403
    with get_session_factory()() as db:
        stored = db.get(User, admin_id)
        assert stored.password_hash.startswith("$argon2id$")
        assert stored.password_hash != INITIAL
        assert verify_password(INITIAL, stored.password_hash)
        with pytest.raises(DuplicateAccountError):
            create_admin(db, AdminCreateRequest(email=admin_email,
                                               full_name="Duplicate", password=INITIAL))


def test_first_login_gate_and_self_profile(accounts):
    client, _, intern_email, _, intern_id = accounts
    first = login(client, intern_email)
    headers = bearer(first)
    assert first.json()["user"]["must_change_password"] is True
    assert first.json()["user"]["role"] == "intern"
    assert client.get("/api/v1/auth/me", headers=headers).json()["id"] == intern_id
    denied = client.get("/api/v1/intern/profile", headers=headers)
    assert denied.status_code == 403
    assert denied.json()["detail"]["code"] == "password_change_required"
    assert client.get("/api/v1/admin/summary", headers=headers).status_code == 403
    assert change(client, headers, old="incorrect-old-password").status_code == 400
    assert change(client, headers, new=INITIAL).status_code == 400
    updated = change(client, headers)
    new_headers = bearer(updated)
    assert updated.json()["user"]["must_change_password"] is False
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    profile = client.get("/api/v1/intern/profile", headers=new_headers)
    assert profile.status_code == 200
    assert profile.json()["department"]["name"] == "Artificial Intelligence"
    assert profile.json()["total_days"] == 60
    assert client.get("/api/v1/admin/summary", headers=new_headers).status_code == 403
    assert login(client, intern_email, INITIAL).status_code == 401
    assert login(client, intern_email, CHANGED).status_code == 200


def test_unknown_wrong_and_disabled_share_generic_error(accounts):
    client, _, intern_email, _, intern_id = accounts
    wrong = login(client, intern_email, "wrong-password")
    unknown = login(client, f"missing-{uuid4().hex}@example.com")
    with get_session_factory()() as db:
        user = db.get(User, intern_id)
        user.is_active = False
        user.auth_version += 1
        db.commit()
    disabled = login(client, intern_email)
    assert wrong.status_code == unknown.status_code == disabled.status_code == 401
    assert wrong.json() == unknown.json() == disabled.json()


def test_disabled_account_cannot_use_existing_token(accounts):
    client, _, intern_email, _, intern_id = accounts
    headers = bearer(login(client, intern_email))
    with get_session_factory()() as db:
        # Verify live is_active check even if an external write forgets revision increment.
        db.get(User, intern_id).is_active = False
        db.commit()
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401


def test_logout_revokes_all_login_sessions(accounts):
    client, admin_email, _, _, _ = accounts
    first = bearer(login(client, admin_email))
    second = bearer(login(client, admin_email))
    assert first != second
    response = client.post("/api/v1/auth/logout", headers=first)
    assert response.status_code == 204 and not response.content
    assert client.get("/api/v1/auth/me", headers=first).status_code == 401
    assert client.get("/api/v1/auth/me", headers=second).status_code == 401
    assert login(client, admin_email).status_code == 200


def test_admin_reset_revokes_intern_tokens_and_requires_change(accounts):
    client, admin_email, intern_email, admin_id, intern_id = accounts
    admin = bearer(login(client, admin_email))
    intern = bearer(change(client, bearer(login(client, intern_email))))
    endpoint = f"/api/v1/admin/interns/{intern_id}/reset-password"
    request = {"new_password": RESET}
    assert client.post(endpoint, headers=intern, json=request).status_code == 403
    assert client.post(f"/api/v1/admin/interns/{admin_id}/reset-password", headers=admin,
                       json=request).status_code == 404
    assert client.post(endpoint, headers=admin, json={"new_password": CHANGED}).status_code == 400
    assert client.post(endpoint, headers=admin, json=request).status_code == 204
    assert client.get("/api/v1/auth/me", headers=intern).status_code == 401
    assert login(client, intern_email, CHANGED).status_code == 401
    new = login(client, intern_email, RESET)
    new_headers = bearer(new)
    assert new.json()["user"]["must_change_password"] is True
    assert client.get("/api/v1/intern/profile", headers=new_headers).status_code == 403


def test_role_authorization_is_from_database_not_token(accounts):
    client, admin_email, _, admin_id, _ = accounts
    headers = bearer(login(client, admin_email))
    with get_session_factory()() as db:
        role = db.scalar(select(Role).where(Role.code == "intern"))
        db.get(User, admin_id).role_id = role.id
        db.commit()
    assert client.get("/api/v1/admin/summary", headers=headers).status_code == 403
    assert client.get("/api/v1/auth/me", headers=headers).json()["role"] == "intern"


def test_browser_session_first_login_csrf_and_revocation(accounts):
    client, _, intern_email, _, intern_id = accounts
    guard = {"X-InternSphere-Request": "1", "Sec-Fetch-Site": "same-origin"}
    response = client.post("/api/v1/auth/browser/login", headers=guard,
                           json={"email": intern_email, "password": INITIAL})
    assert response.status_code == 200
    assert "access_token" not in response.json()
    assert response.json()["user"]["must_change_password"]
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=strict" in response.headers["set-cookie"]
    old = client.cookies.get("intersphere_session")
    assert client.get("/api/v1/auth/me").json()["id"] == intern_id
    assert client.get("/api/v1/intern/profile").status_code == 403
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer invalid"}).status_code == 401
    payload = {"current_password": INITIAL, "new_password": CHANGED}
    assert client.post("/api/v1/auth/browser/change-password", json=payload).status_code == 403
    assert client.post("/api/v1/auth/change-password", headers=guard, json=payload).status_code == 403
    changed = client.post("/api/v1/auth/browser/change-password", headers=guard, json=payload)
    assert changed.status_code == 200
    assert not changed.json()["user"]["must_change_password"]
    assert "access_token" not in changed.json()
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer " + old}).status_code == 401
    assert client.get("/api/v1/intern/profile").json()["total_days"] == 60
    assert client.get("/api/v1/admin/summary").status_code == 403
    assert client.post("/api/v1/auth/logout").status_code == 403
    new = client.cookies.get("intersphere_session")
    assert client.post("/api/v1/auth/logout", headers=guard).status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer " + new}).status_code == 401
