"""Import every mapped model so Alembic can discover all tables."""
from app.models.identity import Department, InternProfile, InternshipDuration, Role, User

__all__ = ["Department", "InternProfile", "InternshipDuration", "Role", "User"]
