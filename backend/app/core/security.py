"""Password hashing and narrowly scoped signed JWT access tokens."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from secrets import token_urlsafe
from uuid import uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from argon2.low_level import Type

from app.core.config import Settings

# Argon2id with per-password random salt. Costs can be tuned with deployment
# measurements; the same hash format records its parameters for verification.
_password_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4, type=Type.ID)
JWT_ALGORITHM = "HS256"
JWT_ISSUER = "intersphere"
JWT_AUDIENCE = "intersphere-api"


def hash_password(password: str) -> str:
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise ValueError("Password must contain 12 to 128 characters.")
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    if not isinstance(password, str) or not 1 <= len(password) <= 128:
        return False
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError, TypeError):
        return False


@lru_cache(maxsize=1)
def dummy_password_hash() -> str:
    """Spend comparable Argon2 work for an unknown email (no real account)."""
    return hash_password(token_urlsafe(32))


@dataclass(frozen=True)
class AccessClaims:
    user_id: int
    auth_version: int


def create_access_token(user_id: int, auth_version: int, settings: Settings,
                        *, now: datetime | None = None) -> str:
    key = settings.jwt_signing_key()
    issued = now or datetime.now(timezone.utc)
    return jwt.encode({
        "sub": str(user_id), "ver": auth_version, "token_type": "access",
        "iss": JWT_ISSUER, "aud": JWT_AUDIENCE,
        "iat": issued, "exp": issued + timedelta(minutes=settings.jwt_access_token_minutes),
        "jti": uuid4().hex,
    }, key, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str, settings: Settings) -> AccessClaims:
    # The algorithm is fixed by the server, never selected from the token header.
    key = settings.jwt_signing_key()
    if len(token) > 4096:
        raise jwt.InvalidTokenError("Invalid access token")
    try:
        payload = jwt.decode(
            token, key, algorithms=[JWT_ALGORITHM], issuer=JWT_ISSUER,
            audience=JWT_AUDIENCE,
            options={"require": ["sub", "ver", "token_type", "iss", "aud", "iat", "exp", "jti"],
                     "strict_aud": True},
        )
    except (TypeError, OverflowError) as exc:
        raise jwt.InvalidTokenError("Invalid access token") from exc
    subject, version = payload["sub"], payload["ver"]
    if (payload["token_type"] != "access" or not isinstance(subject, str)
            or not subject.isascii() or not subject.isdecimal() or len(subject) > 10
            or not 1 <= int(subject) <= 2147483647
            or type(version) is not int or not 1 <= version <= 2147483647
            or not isinstance(payload["jti"], str) or not payload["jti"]
            or type(payload["iat"]) is not int or type(payload["exp"]) is not int
            or payload["exp"] <= payload["iat"]
            or payload["exp"] - payload["iat"] > settings.jwt_access_token_minutes * 60):
        raise jwt.InvalidTokenError("Invalid access token")
    return AccessClaims(int(subject), version)
