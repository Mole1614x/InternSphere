"""Schedule generation and explicit history-preserving reconciliation."""
from datetime import date
from fastapi import HTTPException
from app.models import AssessmentSchedule, InternProfile
from app.services.timeline import milestones


def reconcile_schedule(profile: InternProfile, joining: date, end: date, today: date) -> None:
    desired = {seq: (day, scheduled) for seq, day, scheduled in milestones(joining, end)}
    existing = {row.sequence: row for row in profile.assessments}
    # Never move or remove completed/elapsed milestones via an ordinary profile edit.
    # Future schedule changes can be reconciled; retrospective exceptions belong to Phase 5.
    for seq, row in existing.items():
        if (row.status == "completed" or row.scheduled_date <= today) and desired.get(seq) != (row.milestone_day, row.scheduled_date):
            raise HTTPException(409, "Date change would alter a completed or due/overdue assessment. Preserve history or use a future assessment exception workflow.")
    for seq, row in existing.items():
        if seq not in desired:
            profile.assessments.remove(row)
            # SQLAlchemy orphan handling configured explicitly below.
        elif desired[seq] != (row.milestone_day, row.scheduled_date):
            row.milestone_day, row.scheduled_date = desired[seq]
    for seq, (day, scheduled) in desired.items():
        if seq not in existing:
            profile.assessments.append(AssessmentSchedule(sequence=seq, milestone_day=day,
                                                          scheduled_date=scheduled, status="scheduled"))


def assessment_state(row: AssessmentSchedule, today: date) -> str:
    if row.status == "completed":
        return "completed"
    return "overdue" if row.scheduled_date < today else "due" if row.scheduled_date == today else "upcoming"


def assessment_public(row: AssessmentSchedule, today: date) -> dict:
    return {"id": row.id, "sequence": row.sequence, "milestone_day": row.milestone_day,
            "scheduled_date": row.scheduled_date, "status": assessment_state(row, today),
            "days_until": (row.scheduled_date - today).days,
            "created_at": row.created_at, "updated_at": row.updated_at}


def next_assessment(profile: InternProfile, today: date):
    # Prefer the next upcoming/due milestone; fall back to overdue work.
    ordered = sorted((row for row in profile.assessments if row.status != "completed"),
                     key=lambda row: (row.scheduled_date < today, row.scheduled_date, row.sequence))
    return assessment_public(ordered[0], today) if ordered else None
