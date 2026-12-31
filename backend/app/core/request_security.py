"""Bound request bodies and record safe, correlated HTTP operational metrics."""
import asyncio
import json
import logging
from time import perf_counter
from uuid import uuid4

from starlette.datastructures import MutableHeaders
from starlette.responses import JSONResponse

from app.core.upload_limit import UPLOAD

logger = logging.getLogger("uvicorn.error")
MAX_BODY_BYTES = 1024 * 1024
# SQLAlchemy pool: 5 persistent + 10 overflow connections per worker.
# Keep DB-dependent requests below that ceiling, leaving room for probes.
MAX_CONCURRENT_API = 12
MAX_API_WAITERS = 128
API_WAIT_SECONDS = 10


class RequestSecurity:
    def __init__(self, app, max_body_bytes=MAX_BODY_BYTES,
                 max_concurrent_api=MAX_CONCURRENT_API, wait_seconds=API_WAIT_SECONDS):
        self.app = app
        self.max_body_bytes = max_body_bytes
        self.slots = asyncio.Semaphore(max_concurrent_api)
        self.wait_seconds = wait_seconds
        self.waiting = 0
        # Replace Uvicorn's raw URL access log with the redacted event below.
        logging.getLogger("uvicorn.access").disabled = True

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        request_id = uuid4().hex
        started = perf_counter()
        status = 500
        response_started = False
        scope.setdefault("state", {})["request_id"] = request_id

        async def decorated_send(message):
            nonlocal status, response_started
            if message["type"] == "http.response.start":
                status = message["status"]
                response_started = True
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = request_id
                headers["Server-Timing"] = f"app;dur={(perf_counter()-started)*1000:.2f}"
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["Referrer-Policy"] = "no-referrer"
                headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
                if scope["path"].startswith("/api/") or scope["path"] in ("/health", "/ready"):
                    headers["Cache-Control"] = "no-store"
            await send(message)

        async def reject(code, detail, headers=None):
            await JSONResponse({"detail": detail}, status_code=code, headers=headers)(scope, receive, decorated_send)

        async def dispatch(incoming):
            # Queue on the event loop, not in FastAPI's worker/DB pool. Without
            # this bound a burst can occupy every sync worker waiting for a
            # connection while connection-owning requests await a worker.
            if not scope["path"].startswith("/api/"):
                return await self.app(scope, incoming, decorated_send)
            if self.waiting >= MAX_API_WAITERS:
                return await reject(503, "Service busy. Try again shortly.", {"Retry-After": "2"})
            self.waiting += 1
            try:
                await asyncio.wait_for(self.slots.acquire(), timeout=self.wait_seconds)
            except TimeoutError:
                return await reject(503, "Service busy. Try again shortly.", {"Retry-After": "2"})
            finally:
                self.waiting -= 1
            try:
                await self.app(scope, incoming, decorated_send)
            finally:
                self.slots.release()

        try:
            # Uploads have their own, separately configured multipart streaming cap.
            if scope["method"] in {"POST", "PUT", "PATCH", "DELETE"} and not (
                scope["method"] == "POST" and UPLOAD.fullmatch(scope["path"])
            ):
                values = [v for k, v in scope["headers"] if k == b"content-length"]
                if values:
                    try:
                        if len(values) != 1 or not values[0].isdigit():
                            raise ValueError
                        length = int(values[0])
                    except ValueError:
                        return await reject(400, "Invalid request length.")
                    if length > self.max_body_bytes:
                        return await reject(413, "Request body too large.")
                body = bytearray()
                while True:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        status = 499
                        return
                    fragment = message.get("body", b"")
                    if len(body) + len(fragment) > self.max_body_bytes:
                        return await reject(413, "Request body too large.")
                    body.extend(fragment)
                    if not message.get("more_body", False):
                        break
                if values and len(body) != length:
                    return await reject(400, "Invalid request length.")
                original_receive = receive
                replayed = False

                async def replay():
                    nonlocal replayed
                    if not replayed:
                        replayed = True
                        return {"type": "http.request", "body": bytes(body), "more_body": False}
                    return await original_receive()
                await dispatch(replay)
            else:
                await dispatch(receive)
        except Exception as exc:
            # Do not record raw exception text, SQL parameters, headers or bodies.
            logger.error(json.dumps({"event": "request_error", "request_id": request_id,
                                     "error_type": type(exc).__name__}))
            if response_started:
                raise RuntimeError("Response interrupted.") from None
            await reject(500, "Internal server error.")
        finally:
            route = getattr(scope.get("route"), "path", "unmatched")
            logger.info(json.dumps({"event": "http_request", "request_id": request_id,
                                    "method": scope["method"], "route": route,
                                    "status": status,
                                    "duration_ms": round((perf_counter()-started)*1000, 2)}))
