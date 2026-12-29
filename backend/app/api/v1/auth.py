"""Login, self identity, enforced first login password change, and logout."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.api.dependencies import AuthenticatedUser, DBSession, get_auth_settings, unauthorized
from app.core.config import Settings
from app.core.browser_session import clear_browser_session, require_browser_request, set_browser_session
from app.core.rate_limit import login_limiter
from app.core.security import verify_password
from app.schemas.auth import BrowserSessionResponse, ChangePasswordRequest, LoginRequest, TokenResponse, UserPublic
from app.services.auth import (authenticate, lock_current_user, revoke_sessions,
                               serialize_user, set_password, token_response)

router = APIRouter(prefix="/auth", tags=["Authentication"])
AuthSettings = Annotated[Settings, Depends(get_auth_settings)]


def throttle_login(request: Request) -> None:
    # Use the ASGI peer address; never trust an arbitrary client-supplied header.
    address = request.client.host if request.client else "unknown"
    if not login_limiter.allow(address):
        raise HTTPException(status_code=429, detail="Too many login attempts. Try again shortly.",
                            headers={"Retry-After": str(login_limiter.window_seconds)})


@router.post("/login", response_model=TokenResponse, dependencies=[Depends(throttle_login)])
def login(payload: LoginRequest, settings: AuthSettings, db: DBSession) -> TokenResponse:
    user = authenticate(db, payload.email, payload.password.get_secret_value())
    if user is None:
        raise unauthorized()
    return token_response(user, settings)


@router.post("/browser/login", response_model=BrowserSessionResponse,
             dependencies=[Depends(require_browser_request), Depends(throttle_login)])
def browser_login(payload: LoginRequest, response: Response, settings: AuthSettings,
                  db: DBSession) -> BrowserSessionResponse:
    return set_browser_session(response, login(payload, settings, db), settings)


@router.get("/me", response_model=UserPublic)
def me(user: AuthenticatedUser) -> UserPublic:
    return serialize_user(user)


def _change_password(payload: ChangePasswordRequest, user: AuthenticatedUser,
                     settings: Settings, db: DBSession) -> TokenResponse:
    locked = lock_current_user(db, user)
    if locked is None:
        raise unauthorized()
    current = payload.current_password.get_secret_value()
    new = payload.new_password.get_secret_value()
    if not verify_password(current, locked.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if current == new:
        raise HTTPException(status_code=400, detail="Choose a different password.")
    set_password(locked, new, temporary=False)
    db.commit()
    return token_response(locked, settings)


@router.post("/change-password", response_model=TokenResponse)
def change_password(payload: ChangePasswordRequest, request: Request, user: AuthenticatedUser,
                    settings: AuthSettings, db: DBSession) -> TokenResponse:
    if not request.headers.get("authorization"):
        raise HTTPException(status_code=403, detail="Use the browser password-change endpoint.")
    return _change_password(payload, user, settings, db)


@router.post("/browser/change-password", response_model=BrowserSessionResponse,
             dependencies=[Depends(require_browser_request)])
def browser_change_password(payload: ChangePasswordRequest, response: Response,
                            user: AuthenticatedUser, settings: AuthSettings,
                            db: DBSession) -> BrowserSessionResponse:
    return set_browser_session(response, _change_password(payload, user, settings, db), settings)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(user: AuthenticatedUser, settings: AuthSettings, db: DBSession) -> Response:
    locked = lock_current_user(db, user)
    if locked is None:
        raise unauthorized()
    revoke_sessions(locked)
    db.commit()
    # Intentionally invalidates all sessions for this user, not work sessions.
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_browser_session(response, settings)
    return response
