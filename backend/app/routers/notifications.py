from fastapi import APIRouter
from sqlalchemy import func, select, update

from .directory import Limit, Page
from ..db import now
from ..models import AuditLog, EmailEvent, Notification, User
from ..schemas import Broadcast
from ..security import Actor, Admin, DB, error
from ..services.events import audit, notify
from ..views import listing, public_columns

router = APIRouter(tags=["Notifications and audit"])


@router.get("/notifications")
def notifications(db: DB, actor: Actor, unread_only: bool = False, page: Page = 1, limit: Limit = 20):
    query = select(Notification).where(Notification.user_id == actor.id)
    unread = db.scalar(select(func.count()).select_from(query.where(Notification.read_at.is_(None)).subquery()))
    if unread_only:
        query = query.where(Notification.read_at.is_(None))
    return {**listing(db, query.order_by(Notification.created_at.desc(), Notification.id), page, limit, public_columns),
            "unread": unread}


@router.post("/notifications/read-all", status_code=204)
def read_all(db: DB, actor: Actor):
    db.execute(update(Notification).where(Notification.user_id == actor.id, Notification.read_at.is_(None)).values(read_at=now()))
    db.commit()


@router.post("/notifications/{notification_id}/read", status_code=204)
def read_one(notification_id: str, db: DB, actor: Actor):
    notification = db.scalar(select(Notification).where(Notification.id == notification_id, Notification.user_id == actor.id))
    if not notification:
        error(404, "Notification not found.")
    if not notification.read_at:
        notification.read_at = now()
        db.commit()


@router.post("/notifications/broadcast")
def broadcast(data: Broadcast, db: DB, actor: Admin):
    query = select(User.id).where(User.active)
    if data.user_id:
        query = query.where(User.id == data.user_id)
    if data.role:
        query = query.where(User.role == data.role)
    count = 0
    for user_id in db.scalars(query.execution_options(yield_per=100)):
        notify(db, user_id, data.title, data.body, email=data.email)
        count += 1
    if not count:
        error(404, "No active accounts match this audience.")
    audit(db, actor, "notification.broadcast", "user", data.user_id or actor.id, f"{count} recipient(s) · {data.title}")
    db.commit()
    return {"recipients": count}


@router.get("/audit")
def audit_logs(db: DB, _: Admin, page: Page = 1, limit: Limit = 20, action: str = ""):
    query = select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id)
    if action:
        query = query.where(AuditLog.action.icontains(action, autoescape=True))
    return listing(db, query, page, limit, lambda row: {
        **public_columns(row), "actor_name": row.actor.name if row.actor else "System",
    })


@router.get("/email-events")
def email_events(db: DB, _: Admin, page: Page = 1, limit: Limit = 20):
    query = select(EmailEvent).order_by(EmailEvent.created_at.desc(), EmailEvent.id)
    return listing(db, query, page, limit, lambda row: public_columns(row, ("body", "sensitive")))

