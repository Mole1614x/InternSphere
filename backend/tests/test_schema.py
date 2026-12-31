"""ORM mapping and migrated PostgreSQL constraint tests."""
import os
import unittest
from datetime import date
from uuid import uuid4

from sqlalchemy import inspect, select, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import configure_mappers
from sqlalchemy.schema import CreateTable

from app.db.base import Base
from app.db.connection import get_session_factory
from app.models import Department, InternProfile, InternshipDuration, Role, User


class ModelTests(unittest.TestCase):
    def test_metadata_contains_foundation_tables(self) -> None:
        configure_mappers()
        self.assertTrue(
            {"roles", "departments", "internship_durations", "users", "intern_profiles"}
            <= set(Base.metadata.tables)
        )

    def test_postgresql_ddl_and_relationships(self) -> None:
        ddl = str(CreateTable(InternProfile.__table__).compile(dialect=postgresql.dialect()))
        self.assertIn("FOREIGN KEY(user_id)", ddl)
        self.assertIn("UNIQUE (user_id)", ddl)
        self.assertIn("end_date >= joining_date", ddl)
        self.assertFalse(inspect(User).relationships["intern_profile"].uselist)
        self.assertTrue(inspect(Department).relationships["interns"].uselist)


@unittest.skipUnless(os.getenv("RUN_DB_INTEGRATION") == "1", "requires migrated PostgreSQL")
class PostgreSQLSchemaTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = get_session_factory()()
        self.addCleanup(self.db.close)
        self.addCleanup(self.db.rollback)
        self.role = self.db.scalar(select(Role).where(Role.code == "intern"))
        self.department = self.db.scalar(
            select(Department).where(Department.code == "artificial_intelligence")
        )
        self.duration = self.db.scalar(
            select(InternshipDuration).where(InternshipDuration.code == "15_days")
        )
        self.assertIsNotNone(self.role)
        self.assertIsNotNone(self.department)
        self.assertIsNotNone(self.duration)

    def make_user(self, email: str | None = None) -> User:
        return User(
            role_id=self.role.id,
            full_name="Synthetic schema test",
            email=email or f"schema-{uuid4().hex}@example.com",
            password_hash="not-a-login-credential; rolled-back-test-fixture",
        )

    def make_profile(self, user: User, **overrides) -> InternProfile:
        fields = {
            "user_id": user.id, "department_id": self.department.id,
            "duration_id": self.duration.id, "joining_date": date(2026, 1, 1),
            "end_date": date(2026, 1, 15),
        }
        fields.update(overrides)
        return InternProfile(**fields)

    def assert_rejected(self, row) -> None:
        with self.assertRaises(IntegrityError):
            with self.db.begin_nested():
                self.db.add(row)
                self.db.flush()

    def test_required_lookup_records(self) -> None:
        self.assertTrue({"admin", "intern"} <= set(self.db.scalars(select(Role.code))))
        self.assertTrue({
            "artificial_intelligence", "chip_design", "quantum_computing",
            "data_science", "data_analytics", "business_development",
        } <= set(self.db.scalars(select(Department.code))))
        durations = {
            d.code: (d.unit, d.amount)
            for d in self.db.scalars(select(InternshipDuration))
        }
        self.assertEqual(durations["60_days"], ("days", 60))
        self.assertEqual(durations["2_months"], ("months", 2))
        self.assertEqual(durations["custom_days"], ("custom", None))
        self.assertTrue({"15_days", "30_days", "3_months", "6_months"} <= durations.keys())

    def test_profile_relationship_and_account_defaults(self) -> None:
        user = self.make_user()
        self.db.add(user)
        self.db.flush()
        profile = self.make_profile(user)
        self.db.add(profile)
        self.db.flush()
        self.assertEqual(profile.user.role.code, "intern")
        self.assertEqual(profile.department.code, "artificial_intelligence")
        self.assertEqual(profile.duration.amount, 15)
        self.assertEqual(user.intern_profile.id, profile.id)
        self.assertTrue(user.is_active)
        self.assertTrue(user.must_change_password)
        self.assertEqual(user.auth_version, 1)
        self.assertIsNotNone(user.created_at.tzinfo)

    def test_unique_and_normalized_email(self) -> None:
        user = self.make_user()
        self.db.add(user)
        self.db.flush()
        self.assert_rejected(self.make_user(user.email))
        self.assert_rejected(self.make_user(f"Uppercase-{uuid4().hex}@example.com"))

    def test_unique_intern_profile(self) -> None:
        user = self.make_user()
        self.db.add(user)
        self.db.flush()
        self.db.add(self.make_profile(user))
        self.db.flush()
        self.assert_rejected(self.make_profile(user))

    def test_date_and_custom_duration_constraints(self) -> None:
        user = self.make_user()
        self.db.add(user)
        self.db.flush()
        self.assert_rejected(self.make_profile(user, end_date=date(2025, 12, 31)))
        self.assert_rejected(self.make_profile(user, custom_duration_days=0))

    def test_foreign_key_and_duration_constraints(self) -> None:
        user = self.make_user()
        self.db.add(user)
        self.db.flush()
        self.assert_rejected(self.make_profile(user, department_id=-1))
        self.assert_rejected(InternshipDuration(
            code=f"invalid-{uuid4().hex[:10]}", label="Invalid",
            unit="days", amount=None,
        ))


    def test_backend_only_table_and_sequence_grants(self):
        tables = sorted(set(Base.metadata.tables) | {"alembic_version"})
        for table in tables:
            full = f"public.{table}"
            self.assertTrue(self.db.execute(text(
                "SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass(:name)"
            ), {"name": full}).scalar_one())
        roles = self.db.execute(text(
            "SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')"
        )).scalars().all()
        if os.getenv("CI") == "true":
            self.assertEqual(set(roles), {"anon", "authenticated"})
        for role in roles:
            for table in tables:
                self.assertFalse(self.db.execute(text("""
                    SELECT has_table_privilege(:role, :name,
                        'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                """), {"role": role, "name": f"public.{table}"}).scalar_one())
            leaked = self.db.execute(text("""
                SELECT EXISTS(
                    SELECT 1 FROM pg_class s JOIN pg_depend d ON d.objid=s.oid
                    JOIN pg_class t ON t.oid=d.refobjid
                    JOIN pg_namespace n ON t.relnamespace=n.oid
                    WHERE s.relkind='S' AND d.classid='pg_class'::regclass
                      AND d.refclassid='pg_class'::regclass AND d.deptype IN ('a','i')
                      AND n.nspname='public' AND t.relname=ANY(:tables)
                      AND CASE WHEN s.relkind='S' THEN
                         has_sequence_privilege(:role,s.oid,'USAGE,SELECT,UPDATE') ELSE FALSE END
                )
            """), {"role": role, "tables": tables}).scalar_one()
            self.assertFalse(leaked)
