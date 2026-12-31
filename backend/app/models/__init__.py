"""Import every mapped model so Alembic can discover all tables."""
from app.models.identity import Department, InternProfile, InternshipDuration, Role, User

from app.models.assessment import AssessmentSchedule, AssessmentAttempt, AssessmentResult, AssessmentException, AssessmentHistory
from app.models.task import TaskAssignment, TaskHistory
from app.models.work import Attendance, WorkPolicy, WorkSession, WorkBreak, WorkHistory

__all__ = ["AssessmentAttempt", "AssessmentResult", "AssessmentException", "AssessmentHistory", "Attendance", "WorkPolicy", "WorkSession", "WorkBreak", "WorkHistory", "TaskAssignment", "TaskHistory", "AssessmentSchedule", "Department", "InternProfile", "InternshipDuration", "Role", "User"]

from app.models.project import (Project, ProjectAssignment, ProjectSubmission, ProjectFile,
                                ProjectReview, ProjectHistory, ProjectStorageCleanup)
__all__ += ["Project", "ProjectAssignment", "ProjectSubmission", "ProjectFile",
            "ProjectReview", "ProjectHistory", "ProjectStorageCleanup"]

from app.models.notification import Notification, NotificationPreference, BulkTaskOperation
__all__ += ["Notification","NotificationPreference","BulkTaskOperation"]

from app.models.assessment import DemoAssessmentTemplate, DemoAssessmentQuestion, DemoAssessmentChange
__all__ += ["DemoAssessmentTemplate", "DemoAssessmentQuestion", "DemoAssessmentChange"]
