from datetime import timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import database, now, utc
from .domain import Approval, Role
from .models import AuthSession, CompanyUser, CredentialToken, Student, User

passwords = PasswordHash.recommended()
dummy_password = passwords.hash(token_urlsafe())
bearer = HTTPBearer(auto_error=False)
DB = Annotated[Session, Depends(database)]
VALID_ROLE_VALUES = frozenset(role.value for role in Role)


def error(status: int, message: str):
    raise HTTPException(status, message)


def auth_error():
    raise HTTPException(401, "Sign in to continue.", headers={"WWW-Authenticate": "Bearer"})


def can_authenticate(user):
    return (
        user is not None
        and user.active
        and user.role in VALID_ROLE_VALUES
        and (user.role != Role.ADMIN or user.approval == Approval.APPROVED)
    )


def issue_session(db, user):
    expires = now() + timedelta(minutes=settings().token_minutes)
    session = AuthSession(user_id=user.id, expires_at=expires)
    db.add(session)
    db.flush()
    token = jwt.encode({"sub": user.id, "jti": session.id, "iat": now(), "exp": expires,
                        "iss": "placement-desk", "aud": "placement-api"}, settings().jwt_secret, algorithm="HS256")
    return token


def authenticated_session(db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    if not credentials:
        auth_error()
    try:
        claims = jwt.decode(credentials.credentials, settings().jwt_secret, algorithms=["HS256"],
                            issuer="placement-desk", audience="placement-api",
                            options={"require": ["sub", "jti", "iat", "exp"]})
    except jwt.InvalidTokenError:
        auth_error()
    session = db.get(AuthSession, claims["jti"])
    if not session or session.user_id != claims["sub"] or session.revoked or utc(session.expires_at) <= now():
        auth_error()
    user = db.get(User, session.user_id)
    if not can_authenticate(user):
        auth_error()
    return user, session


def current_user(session=Depends(authenticated_session)):
    return session[0]


def permit(*roles):
    def allowed(user=Depends(current_user)):
        if user.role not in roles:
            error(403, "Your account does not have permission for this operation.")
        return user
    return allowed


Actor = Annotated[User, Depends(current_user)]
Admin = Annotated[User, Depends(permit(Role.ADMIN))]
Candidate = Annotated[User, Depends(permit(Role.STUDENT))]
Recruiter = Annotated[User, Depends(permit(Role.ADMIN, Role.COMPANY))]


def student_for(db, user, lock=False):
    query = select(Student).where(Student.user_id == user.id)
    if lock:
        query = query.with_for_update(of=Student)
    student = db.scalar(query)
    if not student:
        error(403, "A student profile is required.")
    return student


def company_for(db, user, approved=False):
    if user.role != Role.COMPANY:
        error(403, "A company account is required.")
    link = db.scalar(select(CompanyUser).where(CompanyUser.user_id == user.id))
    if not link or link.company.archived:
        error(403, "This company workspace is unavailable.")
    if approved and (link.company.approval != Approval.APPROVED or user.approval != Approval.APPROVED):
        error(403, "The placement cell must approve this company before it can recruit.")
    return link.company


def digest(token):
    return sha256(token.encode("utf-8")).hexdigest()


def credential_token(db, user, kind):
    raw = token_urlsafe(32)
    expires = now() + (timedelta(days=2) if kind == "invite" else timedelta(minutes=30))
    db.add(CredentialToken(user_id=user.id, digest=digest(raw), kind=kind, expires_at=expires))
    return f"{settings().frontend_origin.rstrip('/')}/reset#token={raw}"


def fetch(db, model, identifier, lock=False):
    if lock:
        record = db.scalar(select(model).where(model.id == identifier).with_for_update(of=model)
                           .execution_options(populate_existing=True))
    else:
        record = db.get(model, identifier)
    if record is None:
        error(404, "Record not found.")
    return record

