"""Same-origin browser JWT transport and CSRF boundary.

No CORS policy permits foreign origins to send the required non-simple header.
Cookie-authenticated mutations also reject cross-site/subdomain Fetch Metadata.
"""
from fastapi import HTTPException, Request, Response

from app.core.config import Settings
from app.schemas.auth import BrowserSessionResponse, TokenResponse

COOKIE_NAME = "intersphere_session"
COOKIE_PATH = "/api/v1"
REQUEST_HEADER = "X-InternSphere-Request"


def require_browser_request(request: Request) -> None:
    if (request.headers.get(REQUEST_HEADER) != "1"
            or request.headers.get("sec-fetch-site") not in (None, "same-origin", "none")):
        raise HTTPException(status_code=403, detail="Same-origin browser request required.")


def set_browser_session(response: Response, token: TokenResponse,
                        settings: Settings) -> BrowserSessionResponse:
    response.set_cookie(
        key=COOKIE_NAME, value=token.access_token,
        max_age=token.expires_in, path=COOKIE_PATH,
        httponly=True, secure=settings.auth_cookie_secure, samesite="strict",
    )
    # Crucially, the bearer token is never included in the browser response JSON.
    return BrowserSessionResponse(expires_in=token.expires_in, user=token.user)


def clear_browser_session(response: Response, settings: Settings) -> None:
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH, httponly=True,
                           secure=settings.auth_cookie_secure, samesite="strict")
