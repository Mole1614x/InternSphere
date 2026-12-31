"""Database configuration and readiness contract tests."""
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy.exc import OperationalError

from app.core.config import DatabaseConfigurationError, Settings
from app.db.connection import get_db, get_engine, ping_database
from app.main import app


class DatabaseConfigurationTests(unittest.TestCase):
    def test_url_encodes_special_characters_without_exposing_password(self) -> None:
        settings = Settings(_env_file=None, postgres_password=SecretStr("s@fe:word!"))
        url = settings.database_url()
        self.assertEqual(url.drivername, "postgresql+psycopg")
        self.assertEqual(url.password, "s@fe:word!")
        self.assertNotIn("s@fe:word!", str(url))

    def test_remote_production_requires_tls(self) -> None:
        settings = Settings(_env_file=None, app_env="production", postgres_host="remote.example",
                            postgres_password=SecretStr("test-only"))
        self.assertEqual(settings.database_url().query["sslmode"], "require")
        for insecure in ("disable", "prefer"):
            with self.assertRaises(DatabaseConfigurationError):
                Settings(_env_file=None, app_env="production", postgres_host="remote.example",
                         postgres_password=SecretStr("test-only"), postgres_sslmode=insecure).database_url()

    def test_local_and_verified_tls_modes(self) -> None:
        local = Settings(_env_file=None, app_env="test", postgres_host="127.0.0.1",
                         postgres_password=SecretStr("test-only"))
        self.assertEqual(local.database_url().query["sslmode"], "prefer")
        verified = Settings(_env_file=None, app_env="production", postgres_host="remote.example",
                            postgres_password=SecretStr("test-only"), postgres_sslmode="verify-full")
        self.assertEqual(verified.database_url().query["sslmode"], "verify-full")

    def test_empty_password_rejected(self) -> None:
        with self.assertRaises(DatabaseConfigurationError):
            Settings(_env_file=None, postgres_password=SecretStr("")).database_url()

    @patch("app.db.connection.get_settings")
    def test_engine_uses_postgresql_psycopg_without_opening_connection(self, settings) -> None:
        settings.return_value = Settings(
            _env_file=None, postgres_password=SecretStr("unit-test-only")
        )
        get_engine.cache_clear()
        try:
            engine = get_engine()
            self.assertEqual(engine.dialect.name, "postgresql")
            self.assertEqual(engine.dialect.driver, "psycopg")
            self.assertEqual(engine.pool.checkedout(), 0)
        finally:
            if get_engine.cache_info().currsize:
                get_engine().dispose()
            get_engine.cache_clear()

    def test_invalid_database_port_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            Settings(_env_file=None, postgres_port=65536)


class ReadinessTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    @patch("app.api.health.ping_database")
    def test_ready_when_database_reachable(self, ping) -> None:
        response = self.client.get("/ready")
        ping.assert_called_once_with()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "status": "ready", "service": "InternSphere", "database": "connected"
        })

    @patch("app.api.health.ping_database")
    def test_unavailable_without_leaking_driver_error(self, ping) -> None:
        ping.side_effect = OperationalError("secret connection details", {}, RuntimeError())
        response = self.client.get("/ready")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["database"], "unavailable")
        self.assertNotIn("secret connection details", response.text)
        self.assertEqual(self.client.get("/health").status_code, 200)

    @patch("app.api.health.ping_database")
    def test_missing_database_configuration(self, ping) -> None:
        ping.side_effect = DatabaseConfigurationError("missing password")
        self.assertEqual(self.client.get("/ready").status_code, 503)


@unittest.skipUnless(os.getenv("RUN_DB_INTEGRATION") == "1", "requires running PostgreSQL")
class PostgreSQLIntegrationTests(unittest.TestCase):
    """Opt-in real database smoke tests; no tables or records are modified."""

    def test_database_connection_and_readiness(self) -> None:
        ping_database()
        with TestClient(app) as client:
            response = client.get("/ready")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["database"], "connected")

    def test_request_scoped_session(self) -> None:
        from sqlalchemy import text

        session_scope = get_db()
        session = next(session_scope)
        try:
            self.assertEqual(session.execute(text("SELECT 42")).scalar_one(), 42)
        finally:
            session_scope.close()
