"""Environment-based settings shared by the application and database."""
from functools import lru_cache
from typing import Literal
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class DatabaseConfigurationError(RuntimeError):
    """Required database configuration is missing."""


class AuthConfigurationError(RuntimeError):
    """JWT signing configuration is missing or unsafe."""


class Settings(BaseSettings):
    """Read deployment settings from the environment or the root .env file."""

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    postgres_user: str = "intersphere"
    postgres_password: SecretStr | None = None
    postgres_db: str = "intersphere"
    postgres_host: str = "127.0.0.1"
    postgres_port: int = Field(default=5432, ge=1, le=65535)

    jwt_secret_key: SecretStr | None = None
    jwt_access_token_minutes: int = Field(default=30, ge=5, le=60)
    auth_cookie_secure: bool = True
    organization_timezone: str = "Asia/Kolkata"
    meriton_mode: Literal["disabled", "demo", "real"] = "disabled"
    meriton_demo_enabled: bool = False

    @field_validator("organization_timezone")
    @classmethod
    def valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Use a valid IANA organization timezone.") from None
        return value

    def jwt_signing_key(self) -> str:
        key = self.jwt_secret_key.get_secret_value() if self.jwt_secret_key else ""
        if len(key.encode("utf-8")) < 32:
            raise AuthConfigurationError("Configure a random JWT_SECRET_KEY with at least 32 bytes.")
        return key

    def database_url(self) -> URL:
        if not self.postgres_password or not self.postgres_password.get_secret_value():
            raise DatabaseConfigurationError("Set POSTGRES_PASSWORD before connecting.")
        # URL.create handles passwords containing characters such as @ and : safely.
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load configuration once per application process."""
    return Settings()
