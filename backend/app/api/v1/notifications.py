from typing import Annotated,Literal
from fastapi import APIRouter,Depends,HTTPException,Query
from pydantic import BaseModel,ConfigDict
from sqlalchemy import select,update
from sqlalchemy.dialects.postgresql import insert
from app.api.dependencies import DBSession,require_password_changed
from app.models import User,Notification,NotificationPreference
from app.models.notification import CATEGORIES
from app.services import notifications as svc,work
router=APIRouter(tags=["Notifications"])
Actor=Annotated[User,Depends(require_password_changed)]
Category=Literal["tasks","work","assessments","projects","internship"]
class Preference(BaseModel):
    model_config=ConfigDict(extra="forbid")
    reminders_enabled:bool
@router.get("/notifications")
def listing(user:Actor,db:DBSession,category:Category|None=None,unread:bool=False,page:int=Query(1,ge=1,le=10000),page_size:int=Query(25,ge=1,le=100)):
    return svc.list_for(db,user,category,unread,page,page_size)

@router.post("/notifications/read-all")
def read_all(user:Actor,db:DBSession):
    result=db.execute(update(Notification).where(Notification.recipient_id==user.id,Notification.read_at.is_(None)).values(read_at=work.clock()))
    db.commit();return {"affected":result.rowcount}

@router.post("/notifications/{notification_id:int}/read")
def read(notification_id:int,user:Actor,db:DBSession):
    row=db.scalar(select(Notification).where(Notification.id==notification_id,Notification.recipient_id==user.id).with_for_update())
    if not row:raise HTTPException(404,"Notification not found.")
    if not row.read_at:row.read_at=work.clock();db.commit()
    return svc.public(row)

@router.get("/notifications/preferences")
def preferences(user:Actor,db:DBSession):
    prefs=svc.values(db,user);return {"items":[{"category":c,"reminders_enabled":prefs.get(c,True)} for c in CATEGORIES],"push_available":False}

@router.put("/notifications/preferences/{category}")
def preference(category:Category,body:Preference,user:Actor,db:DBSession):
    db.execute(insert(NotificationPreference).values(user_id=user.id,category=category,reminders_enabled=body.reminders_enabled)
        .on_conflict_do_update(index_elements=["user_id","category"],set_={"reminders_enabled":body.reminders_enabled,"updated_at":work.clock()}))
    db.commit();return {"category":category,"reminders_enabled":body.reminders_enabled}
