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
    postgres_sslmode: Literal["disable", "prefer", "require", "verify-ca", "verify-full"] | None = None

    jwt_secret_key: SecretStr | None = None
    jwt_access_token_minutes: int = Field(default=30, ge=5, le=60)
    auth_cookie_secure: bool = True
    organization_timezone: str = "Asia/Kolkata"
    app_env: Literal["production", "development", "test"] = "production"
    meriton_mode: Literal["disabled", "demo", "real"] = "disabled"
    meriton_demo_enabled: bool = False
    # Explicit operator selection supersedes legacy, isolated-demo-only flags.
    assessment_provider: Literal["disabled", "demo", "meriton"] | None = None
    assessment_expiry_poll_seconds: int = Field(default=15, ge=5, le=120)

    notification_reminder_days: int = Field(default=3, ge=0, le=14)

    project_storage: Literal["disabled", "local", "supabase"] = "disabled"
    project_local_root: Path | None = None
    project_supabase_url: str | None = None
    project_supabase_service_key: SecretStr | None = None
    project_supabase_bucket: str = "intersphere-projects"
    project_max_file_bytes: int = Field(default=8 * 1024 * 1024, ge=1024, le=100 * 1024 * 1024)
    project_max_files: int = Field(default=8, ge=1, le=30)
    project_max_total_bytes: int = Field(default=25 * 1024 * 1024, ge=1024, le=500 * 1024 * 1024)
    project_uploads_per_hour: int = Field(default=30, ge=1, le=1000)
    project_allow_isolated_unscanned: bool = False
    project_scanner: Literal["disabled", "clamd"] = "disabled"
    project_clamd_host: str | None = None
    project_clamd_port: int = Field(default=3310, ge=1, le=65535)
    project_scan_timeout_seconds: int = Field(default=15, ge=1, le=60)

    def isolated_database(self) -> bool:
        return (self.app_env in ("development", "test")
                and self.postgres_host in ("127.0.0.1", "localhost", "::1")
                and self.postgres_db in ("intersphere_demo", "intersphere_ci", "intersphere_browser_ci"))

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
        loopback = self.postgres_host in ("127.0.0.1", "localhost", "::1")
        sslmode = self.postgres_sslmode or ("require" if self.app_env == "production" and not loopback else "prefer")
        if self.app_env == "production" and not loopback and sslmode in ("disable", "prefer"):
            raise DatabaseConfigurationError("Production remote PostgreSQL requires encrypted transport.")
        # URL.create handles passwords containing characters such as @ and : safely.
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
            query={"sslmode": sslmode},
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load configuration once per application process."""
    return Settings()
