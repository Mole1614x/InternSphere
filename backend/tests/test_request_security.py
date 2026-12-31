import json
import logging

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.core.request_security import RequestSecurity


def client():
    app = FastAPI()

    @app.post("/api/v1/example/{identifier}")
    async def echo(request: Request, identifier: str):
        return {"length": len(await request.body())}

    @app.get("/api/v1/failure")
    def failure():
        raise ValueError("secret-value-must-never-appear")

    app.add_middleware(RequestSecurity, max_body_bytes=32)
    return TestClient(app)


def test_security_headers_and_correlation(caplog):
    with caplog.at_level(logging.INFO, logger="uvicorn.error"):
        response = client().post("/api/v1/example/private-id?token=secret-query", content=b"private-content",
                                 headers={"X-Request-ID": "forged-id"})
    assert response.status_code == 200
    assert response.json() == {"length": 15}
    rid = response.headers["x-request-id"]
    assert len(rid) == 32 and rid != "forged-id"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["server-timing"].startswith("app;dur=")
    entries = [json.loads(r.message) for r in caplog.records if r.name == "uvicorn.error"]
    assert any(e["request_id"] == rid and e["route"] == "/api/v1/example/{identifier}" for e in entries)
    assert all(secret not in caplog.text for secret in ["private-id", "secret-query", "private-content", "forged-id"])


def test_overlarge_body_rejected_and_uncacheable():
    r = client().post("/api/v1/example/1", content=b"x" * 33)
    assert r.status_code == 413
    assert r.headers["cache-control"] == "no-store"
    assert r.headers["x-request-id"]


def test_chunked_body_is_bounded():
    r = client().post("/api/v1/example/1", content=iter([b"x" * 20, b"y" * 20]))
    assert r.status_code == 413


def test_unexpected_error_omits_raw_details_and_logs(caplog):
    with caplog.at_level(logging.INFO, logger="uvicorn.error"):
        r = client().get("/api/v1/failure")
    assert r.status_code == 500
    assert r.json() == {"detail": "Internal server error."}
    assert "secret-value-must-never-appear" not in caplog.text
    assert r.headers["x-request-id"]
