"""Milestone reconciliation, lifecycle transitions, provider result validation."""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from fastapi import HTTPException
from sqlalchemy import select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload, joinedload
from app.models import (AssessmentSchedule, AssessmentAttempt, AssessmentHistory,
                        AssessmentResult, AssessmentException, InternProfile, User)
from app.services.timeline import milestones, organization_today
from app.services import meriton, demo_assessments

STATES = ("upcoming", "due", "overdue", "in_progress", "submitted", "evaluation_pending", "completed", "bypassed")
ONGOING = ("in_progress", "submitted", "evaluation_pending")


def fail(message, status=409):
    raise HTTPException(status, message)


def clock():
    return datetime.now(timezone.utc)


def history(row, action, actor_id=None, attempt=None, reason=None, changes=None):
    row.history.append(AssessmentHistory(actor_id=actor_id, attempt_id=attempt.id if attempt else None,
                                        action=action, reason=reason, changes=changes or {}))


def reconcile_schedule(profile: InternProfile, joining: date, end: date, today: date, actor_id=None) -> None:
    desired = {seq: (day, scheduled) for seq, day, scheduled in milestones(joining, end)}
    existing = {row.sequence: row for row in profile.assessments}
    for seq, row in existing.items():
        old_nominal = profile.joining_date + timedelta(days=row.milestone_day-1)
        # An exception's current effective date need not equal the nominal milestone.
        revised = desired.get(seq) != (row.milestone_day, old_nominal)
        protected = row.status not in ("scheduled", "cancelled") or (row.status == "scheduled" and
            (row.scheduled_date <= today or row.attempts or any(h.action == "rescheduled" for h in row.history)))
        if protected and (revised or not joining <= row.scheduled_date <= end):
            fail("Date change would alter a due, completed or excepted assessment. Preserve assessment history.")
    for seq, row in existing.items():
        if seq not in desired and row.status != "cancelled":
            history(row, "schedule_cancelled", actor_id, changes={"scheduled_date": str(row.scheduled_date)})
            row.status, row.version = "cancelled", row.version+1
        elif seq in desired and (row.status == "cancelled" or
                (desired[seq][1] != profile.joining_date + timedelta(days=row.milestone_day-1))):
            old = row.scheduled_date
            row.scheduled_date = desired[seq][1]
            row.status, row.version = "scheduled", row.version+1
            history(row, "schedule_reconciled", actor_id, changes={"previous_date":str(old), "revised_date":str(row.scheduled_date)})
    for seq, (day, scheduled) in desired.items():
        if seq not in existing:
            row = AssessmentSchedule(sequence=seq, milestone_day=day, scheduled_date=scheduled,
                                     original_scheduled_date=scheduled, status="scheduled")
            history(row, "created", actor_id, changes={"scheduled_date":str(scheduled)})
            profile.assessments.append(row)


def assessment_state(row, today):
    if row.status != "scheduled":
        return row.status
    return "overdue" if row.scheduled_date < today else "due" if row.scheduled_date == today else "upcoming"


def utc_stamp(value):
    """Expose a stable UTC instant even when PostgreSQL uses another session timezone."""
    return value.astimezone(timezone.utc) if value is not None else None


def result_public(result):
    if not result:
        return None
    return dict(id=result.id, provider_mode=result.provider_mode, obtained_score=float(result.obtained_score) if result.obtained_score is not None else None,
                maximum_score=float(result.maximum_score) if result.maximum_score is not None else None,
                percentage=float(result.percentage) if result.percentage is not None else None,
                outcome=result.outcome, feedback=result.feedback, evaluated_at=utc_stamp(result.evaluated_at), source=result.source)


def attempt_public(attempt):
    return dict(id=attempt.id, number=attempt.number, status=attempt.status, version=attempt.version,
                launched_at=utc_stamp(attempt.launched_at), submitted_at=utc_stamp(attempt.submitted_at), completed_at=utc_stamp(attempt.completed_at),
                provider_mode=attempt.provider_mode, sync_status=attempt.sync_status,
                sync_error=attempt.sync_error, result=result_public(attempt.result),
                title=attempt.demo_title,deadline_at=utc_stamp(attempt.demo_deadline_at),
                question_count=len(attempt.demo_questions) if attempt.demo_questions is not None else None)


def assessment_public(row, today):
    attempt = row.attempts[-1] if row.attempts else None
    mode = meriton.adapter().mode
    status = assessment_state(row, today)
    profile = row.profile
    eligible = profile.user.is_active and profile.joining_date <= today <= profile.end_date
    available = mode != "unavailable" and (not attempt or attempt.provider_mode == mode)
    return dict(id=row.id, sequence=row.sequence, milestone_day=row.milestone_day, scheduled_date=row.scheduled_date,
                original_scheduled_date=row.original_scheduled_date or row.scheduled_date, status=status,
                rescheduled=any(h.action=="rescheduled" for h in row.history),
                days_until=(row.scheduled_date-today).days, created_at=row.created_at, updated_at=row.updated_at,
                version=row.version, attempt=attempt_public(attempt) if attempt else None,
                provider_mode=attempt.provider_mode if attempt else mode, provider_available=available,
                can_launch=bool(available and ((eligible and status in ("due","overdue")) or (profile.user.is_active and status=="in_progress"))),
                can_sync=bool(available and status in ("submitted","evaluation_pending")),
                can_exception=row.status == "scheduled" and not attempt)


def next_assessment(profile, today):
    rows = [r for r in profile.assessments if r.status not in ("completed","bypassed","cancelled")]
    ordered = sorted(rows, key=lambda r: (0 if r.status in ONGOING else 1 if r.scheduled_date >= today else 2,
                                          r.scheduled_date, r.sequence))
    return assessment_public(ordered[0], today) if ordered else None


def summary(rows):
    counts = {s:sum(r["status"] == s for r in rows) for s in STATES}
    applicable = len(rows)-counts["bypassed"]
    scores = {"demo":[], "real":[]}
    for row in rows:
        result = (row.get("attempt") or {}).get("result")
        if result and result["percentage"] is not None and row["status"] == "completed":
            scores[result["provider_mode"]].append(result["percentage"])
    mode = meriton.adapter().mode
    # Never combine scores across provider provenance; historical demo scores remain
    # explicitly labelled even if live mode is later enabled.
    excluded = sum(r["status"] == "completed" and (r.get("attempt") or {}).get("provider_mode") == "demo" for r in rows) if mode != "demo" else 0
    other_excluded=sum(r["status"]=="completed" and (r.get("attempt") or {}).get("provider_mode")=="real" for r in rows) if mode=="demo" else 0
    counts["completed"] -= excluded+other_excluded
    chosen = scores.get(mode, [])
    return dict(**counts,demo_completions_excluded=excluded,other_provider_completions_excluded=other_excluded,total=len(rows),applicable=applicable,
                completion_percentage=round(100*counts["completed"]/applicable,2) if applicable else None,
                evaluated=len(chosen),average_percentage=round(sum(chosen)/len(chosen),2) if chosen else None,
                highest_percentage=max(chosen) if chosen else None,
                score_provider=mode, sync_failed=sum((r.get("attempt") or {}).get("sync_status")=="failed" for r in rows))


def load_options():
    return (selectinload(AssessmentSchedule.attempts).selectinload(AssessmentAttempt.result),
            selectinload(AssessmentSchedule.history),
            joinedload(AssessmentSchedule.profile).joinedload(InternProfile.user),
            joinedload(AssessmentSchedule.profile).joinedload(InternProfile.department))


def lookup(db, schedule_id, actor, administrative=False, lock=False):
    stmt = select(AssessmentSchedule).join(InternProfile).where(AssessmentSchedule.id == schedule_id,
        AssessmentSchedule.status != "cancelled")
    if not administrative:
        stmt = stmt.where(InternProfile.user_id == actor.id)
    if lock:
        # Same lock ordering as profile updates and work commands. Recheck auth
        # version and profile ownership after the lock serializes concurrent mutations.
        expected = actor.auth_version
        uid = db.scalar(select(InternProfile.user_id).join(AssessmentSchedule).where(AssessmentSchedule.id==schedule_id))
        if uid is None or (not administrative and uid != actor.id):
            fail("Assessment not found.", 404)
        user = db.scalar(select(User).where(User.id==uid).with_for_update(of=User).execution_options(populate_existing=True))
        if not administrative and (not user or not user.is_active or user.must_change_password or user.auth_version != expected):
            fail("Intern account unavailable.",403)
        stmt = stmt.with_for_update(of=AssessmentSchedule).execution_options(populate_existing=True)
    row = db.scalar(stmt.options(*load_options()))
    if row is None:
        fail("Assessment not found.",404)
    return row


def save(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Conflicting assessment records. Refresh and try again.")


def provider_for(row, attempt=None):
    provider = meriton.adapter()
    if provider.mode == "unavailable" or (attempt and provider.mode != attempt.provider_mode):
        fail("Assessment provider unavailable. Contact your administrator.",503)
    return provider


def require_eligibility(row, today):
    profile = row.profile
    if not profile.user.is_active or not profile.joining_date <= today <= profile.end_date:
        fail("Internship is not currently eligible for assessment launch.")
    if today < row.scheduled_date:
        fail("Assessment is not available before its scheduled date.")


def launch(db, actor, schedule_id):
    row = lookup(db,schedule_id,actor,lock=True)
    today = organization_today()
    attempt = row.attempts[-1] if row.attempts else None
    if attempt and expire_attempt(db,row,attempt):
        save(db)
        return {"assessment":assessment_public(row,today),"launch_url":"/intern/assessments","questions":[],"answers":[],"server_now":clock()}
    if not attempt:require_eligibility(row,today)
    if row.status not in ("scheduled","in_progress"):
        fail("Assessment cannot be launched in its current state.")
    provider = provider_for(row,attempt)
    try:
        if attempt:
            dest = meriton.validate_destination(provider.launch_url(attempt.external_attempt_reference),provider.mode)
        else:
            response = provider.launch(row.id)
            if not isinstance(response,meriton.Launch):
                raise meriton.ProviderError("Malformed launch response.")
            dest = meriton.validate_destination(response.destination,provider.mode)
            if not all(isinstance(ref,str) and 0 < len(ref) <= 200 for ref in (response.assessment_reference,response.attempt_reference)):
                raise meriton.ProviderError("Invalid provider reference.")
            # Lock the definition and snapshot exactly the selected version.
            kwargs={}
            launched=clock()
            if provider.mode=="demo":
                template=demo_assessments.rule(db,row.profile.department_id,row.sequence)
                if not template or not template.questions:
                    fail("No demonstration assessment is configured for this department and milestone. Contact your administrator.",409)
                snapshot=provider.snapshot(template)
                kwargs=dict(demo_template_id=template.id,demo_template_version=template.version,demo_title=template.title,
                            demo_deadline_at=launched+timedelta(seconds=template.duration_seconds),
                            demo_questions=snapshot,demo_answers=[None]*len(snapshot))
            attempt = AssessmentAttempt(intern_profile_id=row.intern_profile_id, number=1,
                status="in_progress", launched_at=launched, external_assessment_reference=response.assessment_reference,
                external_attempt_reference=response.attempt_reference, provider_mode=provider.mode, sync_status="ready",**kwargs)
            row.attempts.append(attempt)
            row.status,row.version="in_progress",row.version+1
            db.flush()
            history(row,"launched",actor.id,attempt,changes={"provider_mode":provider.mode,"demo_template_version":attempt.demo_template_version})
            save(db)
    except (meriton.ProviderError, TimeoutError):
        history(row,"provider_failure",actor.id,attempt,reason="Provider launch failed.")
        save(db)
        fail("Assessment provider could not launch the attempt. Retry later.",503)
    questions=provider.questions(attempt.demo_questions) if provider.mode=="demo" else []
    return {"assessment":assessment_public(row,today),"launch_url":dest,"questions":questions,
            "answers":attempt.demo_answers if attempt.demo_questions is not None else [None]*len(questions),"server_now":clock()}


def finalize_demo(db,row,attempt,actor_id=None,expired=False):
    """Complete one timed attempt under the schedule lock; no client score/time."""
    if attempt.status!="in_progress" or attempt.demo_questions is None:return False
    provider=meriton.DemoAssessmentProvider()
    attempt.demo_score=provider.evaluate(attempt.demo_questions,attempt.demo_answers)
    attempt.status="submitted"
    attempt.submitted_at=attempt.demo_deadline_at if expired else clock()
    row.status="submitted"
    history(row,"submitted",actor_id,attempt,reason="Time expired; saved answers submitted automatically." if expired else None,
            changes={"provider_mode":"demo","automatic":expired})
    result=validated_result(attempt,provider.result(attempt))
    attempt.result=AssessmentResult(**result)
    attempt.status="completed";attempt.completed_at=result["evaluated_at"];attempt.version+=1
    row.status="completed";row.version+=1
    history(row,"completed",actor_id,attempt,changes={"provider_mode":"demo","percentage":str(result["percentage"]),"automatic":expired})
    return True


def expire_attempt(db,row,attempt):
    if attempt and attempt.status=="in_progress" and attempt.provider_mode=="demo" and attempt.demo_deadline_at and attempt.demo_deadline_at<=clock():
        return finalize_demo(db,row,attempt,expired=True)
    return False


def expire_due(db,intern_id=None,schedule_id=None,limit=100):
    # Row-lock schedules, not attempts, matching all mutation paths. No user
    # lock is required by the worker; it never updates user/profile data.
    stmt=select(AssessmentSchedule).join(AssessmentAttempt,AssessmentAttempt.schedule_id==AssessmentSchedule.id).where(
        AssessmentAttempt.status=="in_progress",AssessmentAttempt.provider_mode=="demo",
        AssessmentAttempt.demo_deadline_at<=clock())
    if intern_id is not None:stmt=stmt.join(InternProfile,InternProfile.id==AssessmentSchedule.intern_profile_id).where(InternProfile.user_id==intern_id)
    if schedule_id is not None:stmt=stmt.where(AssessmentSchedule.id==schedule_id)
    stmt=stmt.order_by(AssessmentAttempt.demo_deadline_at,AssessmentSchedule.id).limit(limit).with_for_update(of=AssessmentSchedule,skip_locked=True).options(*load_options()).execution_options(populate_existing=True)
    rows=db.scalars(stmt).unique().all()
    if any([expire_attempt(db,row,row.attempts[-1] if row.attempts else None) for row in rows]):
        save(db)


def demo_command(db,actor,schedule_id,payload,submit=False):
    row=lookup(db,schedule_id,actor,lock=True)
    attempt=row.attempts[-1] if row.attempts else None
    if not attempt or attempt.id!=payload.attempt_id or attempt.provider_mode!="demo":
        fail("No matching demonstration attempt.")
    if attempt.status=="completed":
        return assessment_public(row,organization_today())
    # A late request never replaces the last server-accepted answers.
    if expire_attempt(db,row,attempt):
        save(db);return assessment_public(row,organization_today())
    provider=provider_for(row,attempt)
    if provider.mode!="demo":fail("Demonstration submissions are disabled.",404)
    if attempt.status!="in_progress":return assessment_public(row,organization_today())
    if attempt.version!=payload.version:fail("Assessment changed. Refresh and resume.")
    # A started timed attempt may finish even as the internship day rolls over.
    # Active account/auth version is revalidated by lookup.
    if attempt.demo_questions is not None:
        try:answers=provider.validate_answers(attempt.demo_questions,payload.answers)
        except meriton.ProviderError:fail("Invalid demonstration answers.",422)
        attempt.demo_answers=answers
        if submit:
            finalize_demo(db,row,attempt,actor.id)
        else:
            attempt.version+=1
        save(db)
        return assessment_public(row,organization_today())
    # Legacy in-flight v1 attempts retain their original three-question semantics.
    if not submit:fail("Resume or submit your legacy demonstration attempt.",409)
    require_eligibility(row,organization_today())
    try:score=provider.submit(payload.answers)
    except meriton.ProviderError:fail("Invalid demonstration answers.",422)
    attempt.demo_score=score
    attempt.status,attempt.submitted_at,attempt.version="submitted",clock(),attempt.version+1
    row.status,row.version="submitted",row.version+1
    history(row,"submitted",actor.id,attempt)
    save(db);return assessment_public(row,organization_today())


def demo_submit(db,actor,schedule_id,payload):
    return demo_command(db,actor,schedule_id,payload,True)


def demo_save(db,actor,schedule_id,payload):
    return demo_command(db,actor,schedule_id,payload,False)


def number(value):
    if value is None:
        return None
    if isinstance(value,bool) or not isinstance(value,(str,int,float,Decimal)):
        raise meriton.ProviderError("Invalid score.")
    try:
        n=Decimal(str(value))
        if not n.is_finite() or n < 0 or n > Decimal("9999999999.9999") or n != n.quantize(Decimal("0.0001")):
            raise meriton.ProviderError("Invalid score.")
        return n
    except InvalidOperation:
        raise meriton.ProviderError("Invalid score.") from None


def validated_result(attempt,payload):
    if not isinstance(payload,dict):
        raise meriton.ProviderError("Malformed provider result.")
    if (payload.get("external_attempt_reference")!=attempt.external_attempt_reference or
            payload.get("external_assessment_reference")!=attempt.external_assessment_reference):
        raise meriton.ProviderError("Result ownership mismatch.")
    result_id=payload.get("provider_result_id")
    if not isinstance(result_id,str) or not result_id.strip() or len(result_id)>200:
        raise meriton.ProviderError("Invalid provider result reference.")
    earned,maximum,percentage=map(number,(payload.get("obtained_score"),payload.get("maximum_score"),payload.get("percentage")))
    if maximum is not None:
        if maximum<=0 or earned is None or earned>maximum:
            raise meriton.ProviderError("Invalid score range.")
        computed=(earned*100/maximum).quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
        if percentage is not None and percentage.quantize(Decimal(".01"),rounding=ROUND_HALF_UP)!=computed:
            raise meriton.ProviderError("Inconsistent provider percentage.")
        percentage=computed
    if percentage is not None:
        if percentage>100:
            raise meriton.ProviderError("Invalid percentage.")
        percentage=percentage.quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
    if earned is None and percentage is None and payload.get("outcome") is None:
        raise meriton.ProviderError("No evaluated result supplied.")
    outcome,feedback=payload.get("outcome"),payload.get("feedback")
    if outcome is not None and (not isinstance(outcome,str) or not outcome.strip() or len(outcome)>80):
        raise meriton.ProviderError("Invalid evaluation outcome.")
    if feedback is not None and (not isinstance(feedback,str) or len(feedback)>8000):
        raise meriton.ProviderError("Invalid feedback.")
    return dict(provider_result_id=result_id,provider_mode=attempt.provider_mode,obtained_score=earned,
                maximum_score=maximum,percentage=percentage,outcome=outcome,feedback=feedback,evaluated_at=clock(),
                source="fictional_demo" if attempt.provider_mode=="demo" else "provider")


def sync(db,actor,schedule_id,administrative=False):
    row=lookup(db,schedule_id,actor,administrative,lock=True)
    attempt=row.attempts[-1] if row.attempts else None
    if not attempt:
        fail("No assessment attempt to synchronise.")
    if attempt.status=="completed":
        return assessment_public(row,organization_today())
    if attempt.status not in ("submitted","evaluation_pending"):
        fail("Submission must be confirmed before synchronisation.")
    provider=provider_for(row,attempt)
    try:
        data=provider.result(attempt)
        if data is None:
            if attempt.status=="submitted":
                attempt.status,row.status="evaluation_pending","evaluation_pending"
                attempt.version+=1;row.version+=1
                history(row,"evaluation_pending",actor.id,attempt)
        else:
            result=validated_result(attempt,data)
            existing=db.scalar(select(AssessmentResult).where(AssessmentResult.provider_mode==result["provider_mode"],
                AssessmentResult.provider_result_id==result["provider_result_id"]))
            if existing:
                raise meriton.ProviderError("Duplicate provider result.")
            attempt.result=AssessmentResult(**result)
            attempt.status,attempt.completed_at="completed",result["evaluated_at"]
            row.status="completed"
            attempt.version+=1;row.version+=1
            history(row,"completed",actor.id,attempt,changes={"provider_mode":provider.mode,"percentage":str(result["percentage"]) if result["percentage"] is not None else None})
        if attempt.sync_status=="failed":
            history(row,"reconciled",actor.id,attempt)
        attempt.sync_status,attempt.sync_error="ready",None
        save(db)
    except (meriton.ProviderError,TimeoutError):
        attempt.sync_status,attempt.sync_error="failed","Provider result unavailable or invalid."
        attempt.version+=1;row.version+=1
        history(row,"provider_failure",actor.id,attempt,reason=attempt.sync_error)
        save(db)
        fail("Unable to synchronise result. Retry later.",503)
    return assessment_public(row,organization_today())


def exception(db,actor,schedule_id,payload,action):
    row=lookup(db,schedule_id,actor,True,lock=True)
    if row.status!="scheduled" or row.attempts or row.version!=payload.version:
        fail("Assessment cannot be changed: refresh and check status.")
    old=row.scheduled_date
    new=payload.scheduled_date if action=="reschedule" else None
    if new is not None:
        today=organization_today()
        if new==old or new<today or not row.profile.joining_date<=new<=row.profile.end_date:
            fail("Choose a different date within the internship, today or later.",422)
        row.scheduled_date=new
    else:
        row.status="bypassed"
    db.add(AssessmentException(schedule_id=row.id,actor_id=actor.id,exception_type=action,
        original_date=row.original_scheduled_date,previous_date=old,revised_date=new,reason=payload.reason))
    row.version+=1
    history(row,"rescheduled" if new else "bypassed",actor.id,reason=payload.reason,
            changes={"original_date":str(row.original_scheduled_date),"previous_date":str(old),"revised_date":str(new) if new else None})
    save(db)
    return assessment_public(row,organization_today())


def history_public(db,row):
    history_rows=db.execute(select(AssessmentHistory,User.full_name).outerjoin(User,User.id==AssessmentHistory.actor_id)
        .where(AssessmentHistory.schedule_id==row.id).order_by(AssessmentHistory.id.desc())).all()
    return [dict(id=h.id,action=h.action,actor_id=h.actor_id,actor_name=name,attempt_id=h.attempt_id,
                reason=h.reason,changes=h.changes,created_at=h.created_at) for h,name in history_rows]
