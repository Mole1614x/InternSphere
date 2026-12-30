"""Import every mapped model so Alembic can discover all tables."""
from app.models.identity import Department, InternProfile, InternshipDuration, Role, User

from app.models.assessment import AssessmentSchedule
from app.models.task import TaskAssignment, TaskHistory
from app.models.work import Attendance, WorkPolicy, WorkSession, WorkBreak, WorkHistory

__all__ = ["Attendance", "WorkPolicy", "WorkSession", "WorkBreak", "WorkHistory", "TaskAssignment", "TaskHistory", "AssessmentSchedule", "Department", "InternProfile", "InternshipDuration", "Role", "User"]
