"""Server-authoritative work intervals and attendance. All writes lock the intern."""
from datetime import date, datetime, time, timedelta, timezone
from hashlib import sha256
from uuid import uuid4
from zoneinfo import ZoneInfo
from calendar import monthrange
from fastapi import HTTPException
from sqlalchemy import select, or_, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload, joinedload
from app.api.v1.interns import find_intern
from app.core.config import get_settings
from app.models import Attendance, WorkPolicy, WorkSession, WorkBreak, WorkHistory, User, InternProfile

UTC = timezone.utc
OPEN = ("active", "on_break")


def clock():
    # Integer UTC seconds; consistent rounding across sessions and breaks.
    return datetime.now(UTC).replace(microsecond=0)


def zone():
    return ZoneInfo(get_settings().organization_timezone)


def day_of(now):
    return now.astimezone(zone()).date()


def cutoff(day, tz):
    return datetime.combine(day + timedelta(days=1), time.min, ZoneInfo(tz)).astimezone(UTC)


def seconds(start, end):
    return max(0, int((end - start).total_seconds()))


def intervals(session, now):
    end = min(session.check_out or now, session.cutoff_at)
    duration = seconds(session.check_in, end)
    breaks = sum(seconds(max(b.started_at, session.check_in), min(b.ended_at or end, end)) for b in session.breaks)
    return max(0, duration - min(duration, breaks)), min(duration, breaks)


def session_public(session, now):
    productive, breaks = intervals(session, now)
    return dict(id=session.id, version=session.version, attendance_id=session.attendance_id,
                status=session.status, check_in=session.check_in, check_out=session.check_out,
                cutoff_at=session.cutoff_at, completion_reason=session.completion_reason,
                productive_seconds=productive, break_seconds=breaks,
                requires_attention=session.check_out is None and now >= session.cutoff_at,
                breaks=[dict(id=b.id, started_at=b.started_at, ended_at=b.ended_at, break_type=b.break_type,
                             duration_seconds=seconds(b.started_at, min(b.ended_at or now, session.cutoff_at)))
                        for b in session.breaks])


def policy_for(db, day):
    return db.scalar(select(WorkPolicy).where(WorkPolicy.effective_date <= day)
                     .order_by(WorkPolicy.effective_date.desc(), WorkPolicy.id.desc()).limit(1))


def working_day(policy, day):
    return bool(policy.weekday_mask & (1 << day.weekday()))


def policy_public(policy):
    return dict(id=policy.id, effective_date=policy.effective_date, target_minutes=policy.target_minutes,
                working_days=[i for i in range(7) if policy.weekday_mask & (1 << i)],
                timezone=get_settings().organization_timezone, reason=policy.reason, actor_id=policy.actor_id,
                created_at=policy.created_at)


def record_query():
    return select(Attendance).options(selectinload(Attendance.sessions).selectinload(WorkSession.breaks))


def get_record(db, intern_id, day):
    return db.scalar(record_query().where(Attendance.intern_user_id == intern_id, Attendance.attendance_date == day)
                     .execution_options(populate_existing=True))


def get_open(db, intern_id):
    return db.scalar(select(WorkSession).options(selectinload(WorkSession.breaks), joinedload(WorkSession.attendance))
                     .where(WorkSession.intern_user_id == intern_id, WorkSession.check_out.is_(None))
                     .execution_options(populate_existing=True))


def eligible(profile, day):
    return profile.joining_date <= day <= profile.end_date


def totals(record, now):
    productive = breaks = 0
    for s in record.sessions if record else []:
        p, b = intervals(s, now)
        productive += p
        breaks += b
    return productive, breaks


def daily(record, profile, day, policy, now, active=True, detail=False):
    today = day_of(now)
    is_working = working_day(policy, day)
    status = record.status if record else (
        "non_working" if not is_working else "future" if day > today else
        "absent" if day < today and active else "unmarked"
    )
    target = record.target_seconds if record else policy.target_minutes * 60 if is_working else 0
    productive, breaks = totals(record, now)
    raw_productive, raw_breaks = productive, breaks
    if record and record.corrected_productive_seconds is not None:
        productive, breaks = record.corrected_productive_seconds, record.corrected_break_seconds
    sessions = record.sessions if record else []
    opened = next((s for s in sessions if s.check_out is None), None)
    state = opened.status if opened else "checked_out" if sessions else "not_checked_in"
    attention = bool(opened and now >= opened.cutoff_at)
    in_period = eligible(profile, day)
    result = dict(
        id=record.id if record else None, version=record.version if record else 0,
        attendance_date=day, timezone=record.timezone if record else get_settings().organization_timezone, attendance_status=status, working_day=is_working if not record else target > 0,
        eligible=in_period and active and day <= today, final=day < today and not opened,
        target_seconds=target, productive_seconds=productive, break_seconds=breaks,
        raw_productive_seconds=raw_productive, raw_break_seconds=raw_breaks,
        remaining_seconds=max(0, target - productive), overtime_seconds=max(0, productive - target) if target else 0,
        completion_percentage=round(productive * 100 / target, 2) if target else 0,
        target_met=bool(target and productive >= target), status=state,
        requires_attention=attention, check_in=sessions[0].check_in if sessions else None,
        check_out=sessions[-1].check_out if sessions else None,
        session_count=len(sessions), correction_reason=record.correction_reason if record else None,
        corrected_by_id=record.corrected_by_id if record else None, corrected_at=record.corrected_at if record else None,
    )
    if detail:
        result["sessions"] = [session_public(s, now) for s in sessions]
    return result


def event_public(row):
    return dict(id=row.id, actor_id=row.actor_id, intern_user_id=row.intern_user_id,
                action=row.action, created_at=row.created_at, previous_state=row.previous_state, new_state=row.new_state)


def events(db, now, intern_id=None):
    stmt = select(WorkHistory).where(WorkHistory.created_at >= now - timedelta(days=1))
    if intern_id is not None:
        stmt = stmt.where(WorkHistory.intern_user_id == intern_id)
    return [event_public(e) for e in db.scalars(stmt.order_by(WorkHistory.id.desc()).limit(50))]


def current(db, user, now=None):
    now = now or clock()
    day = day_of(now)
    policy = policy_for(db, day)
    profile = user.intern_profile
    record = get_record(db, user.id, day)
    row = daily(record, profile, day, policy, now, user.is_active, detail=True)
    opened = get_open(db, user.id)
    current_session = session_public(opened, now) if opened else row["sessions"][-1] if row["sessions"] else None
    if opened:
        row["status"] = opened.status
        row["requires_attention"] = now >= opened.cutoff_at or not eligible(profile, day)
    reason = None
    if not user.is_active or not eligible(profile, day):
        reason = "Your internship is not currently eligible for check-in."
    elif not row["working_day"]:
        reason = "Today is a non-working day."
    elif row["attendance_status"] in ("on_leave", "absent", "non_working"):
        reason = "Your attendance status must be corrected before check-in."
    elif record and record.corrected_productive_seconds is not None:
        reason = "Today's hours were corrected by an administrator."
    row.update(server_time=now, organization_date=day, timezone=get_settings().organization_timezone,
               session=current_session, can_check_in=not opened and reason is None, eligibility_reason=reason,
               events=events(db, now, user.id))
    return row


def conflict(message):
    raise HTTPException(409, message)


def digest(action, intern_id, payload):
    return sha256((action + ":" + str(intern_id) + ":" + payload.model_dump_json()).encode()).hexdigest()


def replay(db, actor, key, fingerprint):
    existing = db.scalar(select(WorkHistory).where(WorkHistory.actor_id == actor, WorkHistory.request_id == key))
    if existing and existing.request_hash != fingerprint:
        conflict("This request ID was already used for a different operation.")
    return existing is not None


def audit(db, actor, record, session, action, old, new, now, payload, fingerprint, reason=None, changes=None):
    db.add(WorkHistory(actor_id=actor, intern_user_id=record.intern_user_id, attendance_id=record.id,
                       session_id=session.id if session else None, action=action, previous_state=old,
                       new_state=new, created_at=now, reason=reason, changes=changes or {},
                       request_id=payload.request_id, request_hash=fingerprint))


def save(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        conflict("Conflicting work records. Refresh and retry.")


def create_record(db, profile, day, policy, status):
    record = Attendance(intern_user_id=profile.user_id, attendance_date=day, status=status,
                        policy_id=policy.id, timezone=get_settings().organization_timezone,
                        target_seconds=policy.target_minutes * 60 if working_day(policy, day) else 0,
                        version=1)
    db.add(record)
    db.flush()
    return record


def locked_intern(db, intern_id, actor, administrative):
    expected_version = actor.auth_version
    user = find_intern(db, intern_id, lock=True)
    if not administrative and (user.id != actor.id or not user.is_active or user.must_change_password or user.auth_version != expected_version):
        raise HTTPException(403, "Intern account unavailable.")
    return user


def transition(db, actor, intern_id, action, payload, administrative=False):
    user = locked_intern(db, intern_id, actor, administrative)
    now = clock()
    day = day_of(now)
    fingerprint = digest(action, intern_id, payload)
    if replay(db, actor.id, payload.request_id, fingerprint):
        return current(db, user, now)
    opened = get_open(db, intern_id)
    if action == "check_in":
        if opened:
            conflict("A working session is already open.")
        state = current(db, user, now)
        if not state["can_check_in"]:
            conflict(state["eligibility_reason"] or "Check-in is not available.")
        record = get_record(db, intern_id, day)
        # Server clocks cannot create overlapping historical intervals if time moves backwards.
        latest = db.scalar(select(func.max(WorkSession.check_out)).where(WorkSession.intern_user_id == intern_id))
        if latest and latest > now:
            conflict("Server clock has not caught up to the previous session.")
        if record is None:
            record = create_record(db, user.intern_profile, day, policy_for(db, day), "present")
        else:
            record.status, record.version = "present", record.version + 1
        opened = WorkSession(attendance_id=record.id, intern_user_id=intern_id, check_in=now,
                             cutoff_at=cutoff(day, record.timezone), status="active", version=1)
        db.add(opened)
        db.flush()
        old = state["status"]
    else:
        if opened is None or opened.id != payload.session_id:
            conflict("No matching open session. Refresh before retrying.")
        if opened.version != payload.version:
            conflict("Session changed elsewhere. Refresh before retrying.")
        record = opened.attendance
        old = opened.status
        last = max([opened.check_in] + [b.ended_at or b.started_at for b in opened.breaks])
        if now < last:
            conflict("Server clock has not caught up to the previous transition.")
        if action in ("take_break", "resume") and (now >= opened.cutoff_at or not eligible(user.intern_profile, day)):
            conflict("This session has expired. Check out before starting another session.")
        if action == "take_break":
            if old != "active":
                conflict("Only an active session can start a break.")
            db.add(WorkBreak(session_id=opened.id, started_at=now))
            opened.status = "on_break"
        elif action == "resume":
            if old != "on_break":
                conflict("Only a session on break can resume.")
            next(b for b in opened.breaks if b.ended_at is None).ended_at = now
            opened.status = "active"
        elif action in ("check_out", "force_close"):
            end = min(now, opened.cutoff_at)
            for b in opened.breaks:
                if b.ended_at is None:
                    b.ended_at = end
            opened.status, opened.check_out = "checked_out", end
            opened.completion_reason = (payload.reason if administrative else
                                        "Day boundary reached" if now >= opened.cutoff_at else "Intern checked out")
        else:
            raise ValueError("Unknown transition")
        opened.version += 1
        record.version += 1
    audit(db, actor.id, record, opened, action, old, opened.status, now, payload, fingerprint,
          getattr(payload, "reason", None), {"effective_end": opened.check_out.isoformat()} if opened.check_out else {})
    save(db)
    db.expire_all()
    return current(db, user, now)


def close_on_deactivation(db, user, admin, now=None):
    """Caller holds the same intern row lock as all work commands; no internal commit."""
    from app.schemas.work import ForceClose
    now = now or clock()
    opened = get_open(db, user.id)
    if opened is None:
        return
    last = max([opened.check_in] + [b.ended_at or b.started_at for b in opened.breaks])
    if now < last:
        conflict("Server clock has not caught up to the previous transition.")
    end = min(now, opened.cutoff_at)
    reason = "Account deactivated by administrator"
    payload = ForceClose(session_id=opened.id, version=opened.version, request_id=uuid4(), reason=reason)
    previous = opened.status
    for b in opened.breaks:
        if b.ended_at is None:
            b.ended_at = end
    opened.status, opened.check_out, opened.completion_reason = "checked_out", end, reason
    opened.version += 1
    opened.attendance.version += 1
    audit(db, admin.id, opened.attendance, opened, "force_close", previous, "checked_out", now,
          payload, digest("force_close", user.id, payload), reason,
          {"effective_end": end.isoformat(), "trigger": "account_deactivation"})

def audit_history(db, intern_id, day):
    rows = db.execute(select(WorkHistory, User.full_name).join(User, User.id == WorkHistory.actor_id)
                      .join(Attendance, Attendance.id == WorkHistory.attendance_id)
                      .where(WorkHistory.intern_user_id == intern_id, Attendance.attendance_date == day)
                      .order_by(WorkHistory.id.desc()).limit(200))
    return [dict(**event_public(h), actor_name=name, reason=h.reason, changes=h.changes) for h, name in rows]


def correction(db, actor, payload, hours=False):
    user = locked_intern(db, payload.intern_user_id, actor, True)
    now = clock()
    day = payload.attendance_date
    action = "hours_correct" if hours else "attendance_correct"
    fingerprint = digest(action, user.id, payload)
    policy = policy_for(db, day)
    record = get_record(db, user.id, day)
    if replay(db, actor.id, payload.request_id, fingerprint):
        return daily(record, user.intern_profile, day, policy, now, user.is_active, True)
    if not eligible(user.intern_profile, day):
        conflict("Date is outside the internship.")
    if day > day_of(now) and (hours or payload.status != "on_leave"):
        conflict("Only approved leave may be recorded for a future date.")
    if (record.version if record else 0) != payload.version:
        conflict("Attendance changed elsewhere. Refresh and retry.")
    if record and any(s.check_out is None for s in record.sessions):
        conflict("Close the open session before correcting the record.")
    before = daily(record, user.intern_profile, day, policy, now, user.is_active)
    if hours:
        if not record or not record.sessions or record.status != "present":
            conflict("Only a closed present work record can have hours corrected.")
        length = seconds(datetime.combine(day, time.min, ZoneInfo(record.timezone)).astimezone(UTC), cutoff(day, record.timezone))
        if payload.productive_seconds + payload.break_seconds > length:
            conflict("Corrected durations exceed the length of the attendance day.")
        record.corrected_productive_seconds = payload.productive_seconds
        record.corrected_break_seconds = payload.break_seconds
    else:
        if not before["working_day"] and payload.status != "non_working":
            conflict("This date is configured as non-working.")
        if before["working_day"] and payload.status == "non_working":
            conflict("Change the working-day policy rather than overriding a scheduled day.")
        if record and record.sessions and payload.status != "present":
            conflict("A valid work session requires Present attendance.")
        if not record:
            record = create_record(db, user.intern_profile, day, policy, payload.status)
        else:
            record.status = payload.status
    record.version += 1
    record.correction_reason, record.corrected_by_id, record.corrected_at = payload.reason, actor.id, now
    after = daily(record, user.intern_profile, day, policy, now, user.is_active)
    keys = ("attendance_status", "productive_seconds", "break_seconds")
    audit(db, actor.id, record, None, action, before["attendance_status"], after["attendance_status"],
          now, payload, fingerprint, payload.reason, {"before": {k: before[k] for k in keys}, "after": {k: after[k] for k in keys}})
    save(db)
    return daily(record, user.intern_profile, day, policy, now, user.is_active, True)


def range_days(start, end):
    if start > end or (end - start).days > 30:
        raise HTTPException(422, "Select a date range of at most 31 days.")
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


def rows_for(db, users, start, end, now, detail=False):
    days = range_days(start, end)
    policies = list(db.scalars(select(WorkPolicy).where(WorkPolicy.effective_date <= end)
                               .order_by(WorkPolicy.effective_date.desc(), WorkPolicy.id.desc())))
    by_day = {day: next(p for p in policies if p.effective_date <= day) for day in days}
    ids = [u.id for u in users]
    records = {(r.intern_user_id, r.attendance_date): r for r in db.scalars(
        record_query().where(Attendance.intern_user_id.in_(ids), Attendance.attendance_date.between(start, end)))}
    result = []
    for day in reversed(days):
        for u in users:
            rec = records.get((u.id, day))
            if not rec and not eligible(u.intern_profile, day):
                continue
            row = daily(rec, u.intern_profile, day, by_day[day], now, u.is_active, detail)
            row.update(intern_user_id=u.id, intern_name=u.full_name, department_id=u.intern_profile.department_id,
                       department_name=u.intern_profile.department.name, account_active=u.is_active)
            result.append(row)
    return result


def month_bounds(month):
    return month.replace(day=1), month.replace(day=monthrange(month.year, month.month)[1])


def attendance_summary(rows):
    counts = {key: sum(r["attendance_status"] == key for r in rows)
              for key in ("present", "absent", "on_leave", "non_working", "unmarked", "future")}
    denominator = counts["present"] + counts["absent"]
    return dict(**counts, attendance_percentage=round(100 * counts["present"] / denominator, 2) if denominator else None,
                productive_seconds=sum(r["productive_seconds"] for r in rows),
                break_seconds=sum(r["break_seconds"] for r in rows),
                overtime_seconds=sum(r["overtime_seconds"] for r in rows))


def admin_users(db, start, end, department_id=None, intern_id=None, q=""):
    stmt = select(User).join(InternProfile, InternProfile.user_id == User.id).options(
        joinedload(User.intern_profile).joinedload(InternProfile.department)).where(
        or_(InternProfile.joining_date <= end, User.id.in_(select(Attendance.intern_user_id).where(Attendance.attendance_date.between(start, end)))),
        or_(InternProfile.end_date >= start, User.id.in_(select(Attendance.intern_user_id).where(Attendance.attendance_date.between(start, end)))))
    if department_id:
        stmt = stmt.where(InternProfile.department_id == department_id)
    if intern_id:
        stmt = stmt.where(User.id == intern_id)
    if q:
        stmt = stmt.where(User.full_name.icontains(q, autoescape=True))
    return list(db.scalars(stmt.order_by(User.full_name, User.id)))


def admin_summary(db, now):
    day = day_of(now)
    users = admin_users(db, day, day)
    rows = rows_for(db, users, day, day, now)
    # Abandoned open sessions remain visible even if the internship ended or the account was disabled.
    opened = list(db.scalars(select(WorkSession).where(WorkSession.check_out.is_(None))))
    opened_ids = {s.intern_user_id for s in opened}
    attention = sum(s.cutoff_at <= now for s in opened)
    eligible_rows = [r for r in rows if r["eligible"] and r["working_day"] and r["attendance_status"] not in ("on_leave", "absent")]
    idle = [r for r in eligible_rows if r["intern_user_id"] not in opened_ids]
    # Unique monitored population: eligible accounts plus any unresolved open session,
    # even outside today's eligible date range. Each person is counted exactly once.
    return dict(organization_date=day, server_time=now, eligible=len(eligible_rows),
                monitored=len({r["intern_user_id"] for r in eligible_rows} | opened_ids),
                active=sum(s.status == "active" and s.cutoff_at > now for s in opened),
                on_break=sum(s.status == "on_break" and s.cutoff_at > now for s in opened),
                not_checked_in=sum(r["status"] == "not_checked_in" for r in idle),
                checked_out=sum(r["status"] == "checked_out" for r in idle),
                attention=attention, targets_met=sum(r["target_met"] for r in eligible_rows),
                productive_seconds=sum(r["productive_seconds"] for r in rows),
                attendance=attendance_summary(rows), events=events(db, now))
