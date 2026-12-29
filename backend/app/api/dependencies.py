"""Reusable FastAPI dependencies for identity, first-login gate and RBAC."""
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.browser_session import COOKIE_NAME, require_browser_request
from app.core.security import AccessClaims, decode_access_token
from app.db.connection import get_db
from app.models import User

bearer = HTTPBearer(auto_error=False, scheme_name="InternSphereBearer")
DBSession = Annotated[Session, Depends(get_db)]


def unauthorized() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED,
                         detail="Invalid or expired credentials.",
                         headers={"WWW-Authenticate": "Bearer"})


def get_auth_settings(settings: Annotated[Settings, Depends(get_settings)]) -> Settings:
    settings.jwt_signing_key()
    return settings


def get_token_claims(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AccessClaims:
    if request.headers.get("authorization") is not None:
        # An explicit but invalid Authorization header never falls back to a cookie.
        if credentials is None or credentials.scheme.lower() != "bearer":
            raise unauthorized()
        token = credentials.credentials
    else:
        token = request.cookies.get(COOKIE_NAME)
        if not token:
            raise unauthorized()
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            require_browser_request(request)
    try:
        return decode_access_token(token, settings)
    except jwt.InvalidTokenError:
        raise unauthorized() from None


def get_current_user(claims: Annotated[AccessClaims, Depends(get_token_claims)],
                     db: DBSession) -> User:
    user = db.get(User, claims.user_id)
    if (user is None or not user.is_active or user.auth_version != claims.auth_version
            or user.role.code not in ("admin", "intern")):
        raise unauthorized()
    return user


AuthenticatedUser = Annotated[User, Depends(get_current_user)]


def require_password_changed(user: AuthenticatedUser) -> User:
    if user.must_change_password:
        raise HTTPException(status_code=403, detail={
            "code": "password_change_required", "message": "Change your initial password first."
        })
    return user


def require_admin(user: Annotated[User, Depends(require_password_changed)]) -> User:
    if user.role.code != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    return user


def require_intern(user: Annotated[User, Depends(require_password_changed)]) -> User:
    if user.role.code != "intern":
        raise HTTPException(status_code=403, detail="Intern access required.")
    return user


AdminUser = Annotated[User, Depends(require_admin)]
InternUser = Annotated[User, Depends(require_intern)]
