"""Committed domain audit rows are a replayable event source; polling materializes safely."""
from datetime import timedelta
from sqlalchemy import select,func,update
from sqlalchemy.dialects.postgresql import insert
from app.models import (Notification,NotificationPreference,InternProfile,TaskAssignment,TaskHistory,
    AssessmentSchedule,AssessmentHistory,ProjectAssignment,ProjectHistory,Project,Attendance,WorkHistory,WorkSession)
from app.models.notification import CATEGORIES
from app.services import work,meriton
from app.core.config import get_settings

TASK={"created":"New task assigned","edited":"Task updated","reassigned":"Task reassigned","cancelled":"Task cancelled"}
ASSESS={"rescheduled":"Assessment rescheduled","bypassed":"Assessment bypassed","evaluation_pending":"Evaluation pending","completed":"Assessment result available","provider_failure":"Assessment provider unavailable"}
PROJECT={"assigned":"New project assigned","deadline_changed":"Project deadline updated","feedback":"Project feedback received","revision_required":"Project revision required","approved":"Project approved","project_archived":"Project archived","requirements_updated":"Project requirements updated"}
WORK={"attendance_correct":"Attendance corrected","hours_correct":"Working hours corrected","force_close":"Work session closed"}

def values(db,user):
    return {r.category:r.reminders_enabled for r in db.scalars(select(NotificationPreference).where(NotificationPreference.user_id==user.id))}

def materialize(db,user):
    now=work.clock();today=work.day_of(now);cutoff=now-timedelta(days=30)
    prefs=values(db,user);admin=user.role.code=="admin"
    pending=[]
    def add(key,cat,title,entity,created=now,priority=2,message=None,optional=False):
        if optional and not prefs.get(cat,True):return
        pending.append(dict(recipient_id=user.id,event_key=key,category=cat,title=title,message=message or title,
                            entity_id=entity,priority=priority,route={"work":"attendance","internship":"analytics" if admin else "profile"}.get(cat,cat),created_at=created))
    def history(stmt,model,cat,labels,entity,condition=None):
        # Limit only unmaterialized events. Committed history is the recovery log.
        key=cat+":"
        exists=select(Notification.id).where(Notification.recipient_id==user.id,Notification.event_key==func.concat(key,model.id)).exists()
        for h in db.scalars(stmt.where(model.created_at>=cutoff,~exists).order_by(model.id).limit(250)):
            title=labels.get(h.action)
            if condition and not condition(h):continue
            if title and cat=="assessments" and h.action=="completed" and h.changes.get("provider_mode")=="demo":title="Demonstration assessment result available"
            if title:add(key+str(h.id),cat,title,entity(h),h.created_at,priority=1 if h.action in ("revision_required","provider_failure") else 2)
    from app.services.assessments import expire_due
    expire_due(db,intern_id=None if admin else user.id)
    if not admin:
        profile=user.intern_profile
        if not profile:return
        history(select(TaskHistory).join(TaskAssignment).where(TaskHistory.intern_user_id==user.id,TaskAssignment.intern_user_id==user.id,
            (TaskHistory.action.in_(TASK) | ((TaskHistory.action=="status_changed") & (TaskHistory.new_status=="completed")))),
            TaskHistory,"tasks",TASK|{"status_changed":"Task completed"},lambda h:h.task_id)
        history(select(AssessmentHistory).join(AssessmentSchedule).where(AssessmentSchedule.intern_profile_id==profile.id,AssessmentHistory.action.in_(ASSESS)),
            AssessmentHistory,"assessments",ASSESS,lambda h:h.schedule_id,
            lambda h:not (h.action=="completed" and h.changes.get("provider_mode")!=meriton.adapter().mode))
        history(select(ProjectHistory).join(ProjectAssignment,ProjectHistory.assignment_id==ProjectAssignment.id).where(
            ProjectAssignment.intern_profile_id==profile.id,ProjectHistory.action.in_(PROJECT)),ProjectHistory,"projects",PROJECT,lambda h:h.assignment_id)
        history(select(WorkHistory).where(WorkHistory.intern_user_id==user.id,WorkHistory.action.in_(WORK)),
                WorkHistory,"work",WORK,lambda h:h.attendance_id)
        if profile.joining_date<=today<=profile.end_date:
            threshold=get_settings().notification_reminder_days
            def deadline(cat,id,day,title):
                delta=(day-today).days
                if delta<=threshold:
                    label="overdue" if delta<0 else "due today" if delta==0 else "approaching"
                    add(f"deadline:{cat}:{id}:{day}:{label}",cat,f"{title} {label}",id,priority=1 if delta<=0 else 2,
                        message=f"Deadline: {day}",optional=True)
            for row in db.scalars(select(TaskAssignment).where(TaskAssignment.intern_user_id==user.id,TaskAssignment.status.in_(("not_started","in_progress","pending","blocked")),
                TaskAssignment.due_date<=today+timedelta(days=threshold)).limit(500)):
                deadline("tasks",row.id,row.due_date,"Task")
            for row in db.scalars(select(AssessmentSchedule).where(AssessmentSchedule.intern_profile_id==profile.id,AssessmentSchedule.status=="scheduled",
                AssessmentSchedule.scheduled_date<=today+timedelta(days=threshold)).limit(250)):
                deadline("assessments",row.id,row.scheduled_date,"Assessment")
            for row in db.scalars(select(ProjectAssignment).join(Project).where(ProjectAssignment.intern_profile_id==profile.id,Project.archived_at.is_(None),
                ProjectAssignment.status.in_(("assigned","draft","revision_required")),ProjectAssignment.deadline<=today+timedelta(days=threshold)).limit(250)):
                deadline("projects",row.id,row.deadline,"Project")
            deadline("internship",profile.id,profile.end_date,"Internship completion")
            record=work.get_record(db,user.id,today)
            if record:
                row=work.daily(record,profile,today,work.policy_for(db,today),now)
                if row["target_met"]:add(f"work-target:{today}","work","Daily target reached",record.id,optional=True)
            policy=work.policy_for(db,today-timedelta(days=1))
            yesterday=today-timedelta(days=1)
            if work.eligible(profile,yesterday) and policy and work.working_day(policy,yesterday) and not work.get_record(db,user.id,yesterday):
                add(f"missing-attendance:{yesterday}","work","Attendance requires attention",None,priority=1,message=f"No attendance record for {yesterday}.",optional=True)
    else:
        history(select(AssessmentHistory).where(AssessmentHistory.action=="completed"),
            AssessmentHistory,"assessments",{"completed":"Assessment result available"},lambda h:h.schedule_id,
            lambda h:h.changes.get("provider_mode")==meriton.adapter().mode)
        history(select(ProjectHistory).where(ProjectHistory.action.in_(("submitted","resubmitted"))),
            ProjectHistory,"projects",{"submitted":"Project submitted for review","resubmitted":"Revised project submitted"},lambda h:h.assignment_id)
        for row in db.scalars(select(WorkSession).where(WorkSession.check_out.is_(None),WorkSession.cutoff_at<=now).limit(250)):
            add(f"session-attention:{row.id}","work","Work session requires attention",row.attendance_id,priority=1,optional=True)
    if pending:
        db.execute(insert(Notification).values(pending).on_conflict_do_nothing(index_elements=["recipient_id","event_key"]))
    db.commit()

def public(row):
    return dict(id=row.id,category=row.category,title=row.title,message=row.message,entity_id=row.entity_id,priority=row.priority,
                route=row.route,created_at=row.created_at,read_at=row.read_at,event_key=row.event_key)

def list_for(db,user,category=None,unread=False,page=1,size=25):
    materialize(db,user)
    scope=[Notification.recipient_id==user.id]
    count=db.scalar(select(func.count()).select_from(Notification).where(*scope,Notification.read_at.is_(None)))
    filters=scope+([Notification.category==category] if category else [])+([Notification.read_at.is_(None)] if unread else [])
    total=db.scalar(select(func.count()).select_from(Notification).where(*filters))
    rows=db.scalars(select(Notification).where(*filters).order_by(Notification.created_at.desc(),Notification.id.desc()).offset((page-1)*size).limit(size))
    return dict(total=total,unread_count=count,page=page,page_size=size,items=[public(row) for row in rows],push_available=False)
