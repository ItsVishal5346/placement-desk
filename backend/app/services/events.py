import logging
import smtplib
import ssl
from email.message import EmailMessage
from time import sleep

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import engine, now
from ..domain import Approval, Role
from ..models import AuditLog, CompanyUser, EmailEvent, Notification, User

logger = logging.getLogger("placement.email")


def audit(db, actor, action, entity, entity_id, detail=""):
    db.add(AuditLog(actor_id=actor.id if actor else None, action=action, entity=entity, entity_id=entity_id, detail=detail))


def notify(db, user_id, title, body, href="", email=True):
    db.add(Notification(user_id=user_id, title=title, body=body, href=href))
    if email:
        recipient = db.get(User, user_id)
        if recipient and recipient.active:
            enqueue(db, recipient.email, title, body)


def admins(db, title, body, href=""):
    ids = db.scalars(select(User.id).where(User.active, User.role == Role.ADMIN, User.approval == Approval.APPROVED))
    for user_id in ids:
        notify(db, user_id, title, body, href)


def company_users(db, company_id, title, body, href=""):
    ids = db.scalars(select(CompanyUser.user_id).join(User).where(CompanyUser.company_id == company_id, User.active))
    for user_id in ids:
        notify(db, user_id, title, body, href)


def enqueue(db, recipient, subject, body, sensitive=False):
    db.add(EmailEvent(recipient=recipient, subject=subject, body=body, sensitive=sensitive))


def smtp_send(event):
    cfg = settings()
    message = EmailMessage()
    message["From"] = cfg.smtp_sender
    message["To"] = event.recipient
    message["Subject"] = event.subject
    message.set_content(event.body)
    if cfg.smtp_mode == "ssl":
        connection = smtplib.SMTP_SSL(cfg.smtp_host, cfg.smtp_port, context=ssl.create_default_context(), timeout=10)
    else:
        connection = smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=10)
    with connection as server:
        if cfg.smtp_mode == "starttls":
            server.starttls(context=ssl.create_default_context())
        if cfg.smtp_user:
            server.login(cfg.smtp_user, cfg.smtp_password)
        server.send_message(message)


def send_next():
    from datetime import timedelta

    cfg = settings()
    with Session(engine()) as db, db.begin():
        event = db.scalar(
            select(EmailEvent).where(
                (EmailEvent.status == "queued") | (
                    (EmailEvent.status == "retry") & (EmailEvent.attempted_at < now() - timedelta(minutes=2))
                )
            ).order_by(EmailEvent.created_at).limit(1).with_for_update(skip_locked=True)
        )
        if not event:
            return False
        event.attempts += 1
        event.attempted_at = now()
        if not cfg.smtp_host or not cfg.smtp_sender:
            event.status = "logged"
            logger.info("SMTP disabled. Recorded email event %s (%s).", event.id, event.subject)
        else:
            try:
                smtp_send(event)
                event.status = "sent"
            except (OSError, smtplib.SMTPException, ValueError) as error:
                event.status = "failed" if event.attempts >= 5 else "retry"
                logger.warning("Email event %s attempt %s failed (%s).", event.id, event.attempts, type(error).__name__)
        if event.sensitive and event.status in {"sent", "logged", "failed"}:
            event.body = ""
        return True


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    while True:
        if not send_next():
            sleep(2)

