"""Admin-owned department/milestone MCQ definitions. No intern-facing answer keys."""
from fastapi import HTTPException
from sqlalchemy import select,func,or_,case
from sqlalchemy.orm import selectinload
from sqlalchemy.exc import IntegrityError
from app.models import Department,DemoAssessmentTemplate as Template,DemoAssessmentQuestion as Question,DemoAssessmentChange as Change

def fail(message,status=409):
    raise HTTPException(status,message)

def public(t):
    return dict(id=t.id,department_id=t.department_id,sequence=t.sequence,title=t.title,
        duration_seconds=t.duration_seconds,version=t.version,updated_at=t.updated_at,
        questions=[dict(prompt=q.prompt,options=q.options,correct_index=q.correct_index) for q in t.questions])

def listing(db,department_id,page,size):
    q=select(Template)
    if department_id is not None:q=q.where(Template.department_id==department_id)
    count=db.scalar(select(func.count()).select_from(q.subquery()))
    rows=db.scalars(q.options(selectinload(Template.questions)).order_by(Template.department_id,Template.sequence).offset((page-1)*size).limit(size))
    return dict(items=[public(t) for t in rows],total=count,page=page,page_size=size)

def rule(db,department_id,sequence):
    # Prefer exact milestone, otherwise department default. Lock chosen
    # definition before loading children so a concurrent admin edit cannot mix versions.
    return db.scalar(select(Template).where(Template.department_id==department_id,
        Template.sequence.in_([0,sequence])).order_by(Template.sequence.desc()).limit(1)
        .with_for_update(of=Template).options(selectinload(Template.questions)))

def save_template(db,actor,payload,template_id=None):
    if not db.get(Department,payload.department_id):fail("Department not found.",404)
    if template_id is not None:
        t=db.scalar(select(Template).where(Template.id==template_id).with_for_update(of=Template).options(selectinload(Template.questions)))
        if not t:fail("Assessment definition not found.",404)
        if t.version!=payload.version:fail("Assessment definition changed. Reload before editing.")
        if t.department_id!=payload.department_id or t.sequence!=payload.sequence:
            fail("Department and milestone cannot be changed; create another definition.",422)
        before=public(t)
        # Dates aren't JSON values. Record full previous question keys in admin-only history.
        before.pop("updated_at",None)
        t.questions.clear();db.flush();t.version+=1
    else:
        before=None
        t=Template(department_id=payload.department_id,sequence=payload.sequence,version=1)
        db.add(t)
    t.title=payload.title;t.duration_seconds=payload.duration_seconds;t.updated_by_id=actor.id
    t.questions=[Question(position=i,**q.model_dump()) for i,q in enumerate(payload.questions)]
    try:
        db.flush()
        after=public(t);after.pop("updated_at",None)
        db.add(Change(template_id=t.id,actor_id=actor.id,version=t.version,changes={"before":before,"after":after}))
        db.commit()
    except IntegrityError:
        db.rollback();fail("An assessment definition for this department and milestone already exists.")
    db.refresh(t);return public(t)

def history(db,id):
    if not db.get(Template,id):fail("Assessment definition not found.",404)
    return [dict(id=h.id,actor_id=h.actor_id,version=h.version,created_at=h.created_at,changes=h.changes) for h in db.scalars(select(Change).where(Change.template_id==id).order_by(Change.id.desc()).limit(50))]
