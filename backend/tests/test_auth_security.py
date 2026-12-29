"""Unit and HTTP contract tests for security without a database server."""
from datetime import datetime, timedelta, timezone
from secrets import token_urlsafe
from unittest.mock import Mock

import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import AuthConfigurationError, Settings, get_settings
from app.core.rate_limit import LoginRateLimiter, login_limiter
from app.core.security import (
    AccessClaims, JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER,
    create_access_token, decode_access_token, hash_password, verify_password,
)
from app.db.connection import get_db
from app.main import app
from app.schemas.auth import AdminCreateRequest, ChangePasswordRequest


@pytest.fixture
def settings():
    return Settings(_env_file=None, jwt_secret_key=token_urlsafe(48))


@pytest.fixture
def auth_client(settings):
    fake_db = Mock()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: fake_db
    login_limiter.clear()
    try:
        with TestClient(app) as client:
            yield client, fake_db
    finally:
        app.dependency_overrides.clear()
        login_limiter.clear()


def test_argon2id_salted_passwords_and_verification():
    password = "test-password-only-123"
    first, second = hash_password(password), hash_password(password)
    assert first.startswith("$argon2id$")
    assert first != second and password not in first
    assert verify_password(password, first)
    assert not verify_password("wrong-password", first)
    assert not verify_password(password, "not-a-valid-hash")


def test_password_policy_and_whitespace_preserved():
    with pytest.raises(ValueError):
        hash_password("short")
    with pytest.raises(ValidationError):
        ChangePasswordRequest(current_password="old", new_password="short")
    request = AdminCreateRequest(
        email=" person@example.com ", full_name="  Test Person  ", password="  long password  "
    )
    assert request.email == "person@example.com"
    assert request.full_name == "Test Person"
    assert request.password.get_secret_value() == "  long password  "


def test_signing_secret_has_no_unsafe_default():
    for key in (None, "", "short"):
        with pytest.raises(AuthConfigurationError):
            Settings(_env_file=None, jwt_secret_key=key).jwt_signing_key()


def test_jwt_required_claims_and_expiry(settings):
    token = create_access_token(42, 3, settings)
    assert decode_access_token(token, settings) == AccessClaims(42, 3)
    raw = jwt.decode(token, settings.jwt_signing_key(), algorithms=[JWT_ALGORITHM],
                     issuer=JWT_ISSUER, audience=JWT_AUDIENCE)
    assert "password" not in raw and "email" not in raw and "role" not in raw
    assert raw["exp"] - raw["iat"] == 30 * 60
    old = create_access_token(42, 3, settings, now=datetime.now(timezone.utc) - timedelta(hours=2))
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(old, settings)


def test_rejects_tampered_signature_and_wrong_keys(settings):
    token = create_access_token(42, 1, settings)
    header, payload, signature = token.split(".")
    altered = signature.replace(signature[0], "B" if signature[0] == "A" else "A", 1)
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(".".join((header, payload, altered)), settings)
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(token, Settings(_env_file=None, jwt_secret_key=token_urlsafe(48)))


@pytest.mark.parametrize("changes", [
    {"sub": "0"}, {"sub": "9999999999"}, {"ver": True}, {"ver": 0},
    {"aud": "other-api"}, {"iss": "other-issuer"}, {"token_type": "refresh"},
    {"iat": None}, {"exp": None}, {"jti": ""},
])
def test_rejects_malformed_or_wrong_context_claims(settings, changes):
    token = create_access_token(42, 3, settings)
    data = jwt.decode(token, settings.jwt_signing_key(), algorithms=[JWT_ALGORITHM],
                      issuer=JWT_ISSUER, audience=JWT_AUDIENCE)
    data.update(changes)
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(jwt.encode(data, settings.jwt_signing_key(), algorithm="HS256"), settings)


def test_rejects_unsecured_or_missing_claim_token(settings):
    now = int(datetime.now(timezone.utc).timestamp())
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(jwt.encode({"sub": "42", "exp": now + 10}, key="", algorithm="none"), settings)
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(jwt.encode({"sub": "42"}, settings.jwt_signing_key(), algorithm="HS256"), settings)


def test_rate_limit_sliding_window_and_capacity():
    limiter = LoginRateLimiter(limit=2, window_seconds=60, max_clients=2)
    assert limiter.allow("a", now=1)
    assert limiter.allow("a", now=2)
    assert not limiter.allow("a", now=3)
    assert limiter.allow("b", now=3)
    assert not limiter.allow("c", now=4)
    assert limiter.allow("c", now=64)  # expired buckets reclaimed
    assert limiter.allow("a", now=65)


def test_missing_and_invalid_bearer_rejected_before_database(auth_client):
    client, db = auth_client
    for headers in ({}, {"Authorization": "Bearer broken-token"}, {"Authorization": "Basic example"}):
        response = client.get("/api/v1/auth/me", headers=headers)
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"
        assert response.headers["cache-control"] == "no-store"
    db.get.assert_not_called()


def test_validation_does_not_echo_submitted_secrets(auth_client):
    client, db = auth_client
    secret = "this-test-password-should-not-be-returned"
    response = client.post("/api/v1/auth/login", json={"email": "invalid-email", "password": secret, "extra": secret})
    assert response.status_code == 422
    assert secret not in response.text
    assert all("input" not in item and "ctx" not in item for item in response.json()["detail"])
    too_long = "x" * 129
    response = client.post("/api/v1/auth/login", json={
        "email": "test@example.com", "password": too_long
    })
    assert response.status_code == 422
    assert too_long not in response.text
    db.scalar.assert_not_called()


def test_missing_signing_configuration_fails_closed(auth_client):
    client, db = auth_client
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, jwt_secret_key=None)
    response = client.post("/api/v1/auth/login", json={
        "email": "test@example.com", "password": "synthetic-password"
    })
    assert response.status_code == 503
    assert "JWT_SECRET_KEY" not in response.text
    assert client.get("/health").status_code == 200
    db.scalar.assert_not_called()


def test_http_login_throttle(auth_client):
    client, db = auth_client
    # Avoid running real password verification repeatedly; invalid schema is
    # still metered so attackers cannot abuse validation for free.
    for _ in range(login_limiter.limit):
        assert client.post("/api/v1/auth/login", json={}).status_code == 422
    response = client.post("/api/v1/auth/login", json={})
    assert response.status_code == 429
    assert response.headers["retry-after"] == str(login_limiter.window_seconds)
    db.scalar.assert_not_called()


def test_openapi_documents_bearer_and_password_fields(auth_client):
    client, _ = auth_client
    doc = client.get("/openapi.json").json()
    assert doc["components"]["securitySchemes"]["InternSphereBearer"]["scheme"] == "bearer"
    assert doc["paths"]["/api/v1/auth/me"]["get"]["security"]
    assert doc["paths"]["/api/v1/admin/summary"]["get"]["security"]


def test_browser_mutations_require_same_origin_header(auth_client):
    client, db = auth_client
    for headers in ({}, {"X-InternSphere-Request": "1", "Sec-Fetch-Site": "cross-site"},
                    {"X-InternSphere-Request": "1", "Sec-Fetch-Site": "same-site"}):
        assert client.post("/api/v1/auth/browser/login", headers=headers, json={}).status_code == 403
    db.scalar.assert_not_called()


def test_secure_browser_cookie_contract(settings):
    from fastapi import Response
    from app.core.browser_session import set_browser_session, clear_browser_session
    from app.schemas.auth import TokenResponse, UserPublic
    token = TokenResponse(access_token="test-only-token", expires_in=1800,
                          user=UserPublic(id=1, email="test@example.com", full_name="Test",
                                          role="admin", is_active=True, must_change_password=False))
    response = Response()
    body = set_browser_session(response, token, settings)
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie and "Secure" in cookie and "SameSite=strict" in cookie
    assert "Path=/api/v1" in cookie and "Max-Age=1800" in cookie and "Domain=" not in cookie
    assert "access_token" not in body.model_dump()
    clear = Response()
    clear_browser_session(clear, settings)
    assert "Max-Age=0" in clear.headers["set-cookie"]


def test_calendar_progress_boundaries():
    from datetime import date
    from app.services.auth import calendar_progress
    start, end = date(2026, 1, 1), date(2026, 3, 1)
    assert calendar_progress(start, end, date(2025, 12, 31)) == {
        "total_days": 60, "current_day": 0, "completed_days": 0, "remaining_days": 60}
    assert calendar_progress(start, end, start)["current_day"] == 1
    assert calendar_progress(start, end, date(2026, 1, 21)) == {
        "total_days": 60, "current_day": 21, "completed_days": 20, "remaining_days": 40}
    assert calendar_progress(start, end, end)["completed_days"] == 59
    assert calendar_progress(start, end, date(2026, 3, 2))["completed_days"] == 60
