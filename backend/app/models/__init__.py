"""Import every mapped model so Alembic can discover all tables."""
from app.models.identity import Department, InternProfile, InternshipDuration, Role, User

from app.models.assessment import AssessmentSchedule

__all__ = ["AssessmentSchedule", "Department", "InternProfile", "InternshipDuration", "Role", "User"]
