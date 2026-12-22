from secrets import token_urlsafe

from fastapi import APIRouter, Depends
from sqlalchemy import select, update

from ..db import now, utc
from ..domain import Approval, Role
from ..models import AuthSession, Company, CompanyUser, CredentialToken, Student, StudentAcademic, User, uid
from ..schemas import CompanyRegistration, Forgot, Invite, Login, LoginView, Reset, StudentRegistration, UserView
from ..security import Actor, Admin, DB, authenticated_session, can_authenticate, credential_token, digest, dummy_password, error, issue_session, passwords
from ..services.events import admins, audit, enqueue
from ..views import user_view

router = APIRouter(prefix="/auth", tags=["Authentication"])


def create_student(db, email, name, student_code, password, approval):
    student_code = student_code.strip().upper()
    if not student_code or len(name.strip()) < 2:
        error(422, "Enter a student name and ID.")
    if db.scalar(select(Student.id).where(Student.student_code == student_code)):
        error(409, "That student ID is registered.")
    user = User(email=email.lower(), name=name.strip(), password_hash=passwords.hash(password),
                role=Role.STUDENT, approval=approval)
    student = Student(user=user, student_code=student_code, academics=StudentAcademic())
    db.add(student)
    db.flush()
    return user, student


def unique_email(db, email):
    if db.scalar(select(User.id).where(User.email == email.lower())):
        error(409, "That email address is registered.")


@router.post("/register/student", response_model=UserView, status_code=201)
def register_student(data: StudentRegistration, db: DB):
    unique_email(db, data.email)
    user, student = create_student(db, data.email, data.name, data.student_code, data.password, Approval.PENDING)
    admins(db, "Student registration pending", f"{user.name} registered for placement.", f"/students/{student.id}")
    audit(db, user, "student.registered", "student", student.id)
    db.commit()
    return user_view(user)


@router.post("/register/company", response_model=UserView, status_code=201)
def register_company(data: CompanyRegistration, db: DB):
    unique_email(db, data.email)
    if len(data.name.strip()) < 2 or len(data.company_name.strip()) < 2:
        error(422, "Enter the recruiter and company names.")
    user = User(email=data.email.lower(), name=data.name.strip(), password_hash=passwords.hash(data.password), role=Role.COMPANY)
    company = Company(name=data.company_name.strip(), company_code=f"CO-{uid()[:10].upper()}",
                      email=data.email.lower(), hr_name=user.name, hr_email=data.email.lower())
    db.add_all((user, company))
    db.flush()
    db.add(CompanyUser(user_id=user.id, company_id=company.id))
    admins(db, "Company registration pending", f"{company.name} requested recruiter access.", f"/companies/{company.id}")
    audit(db, user, "company.registered", "company", company.id)
    db.commit()
    return user_view(user)


@router.post("/invite/student", status_code=201)
def invite_student(data: Invite, db: DB, admin: Admin):
    unique_email(db, data.email)
    user, student = create_student(db, data.email, data.name, data.student_code, token_urlsafe(), Approval.APPROVED)
    link = credential_token(db, user, "invite")
    enqueue(db, user.email, "Your placement portal invitation", f"Choose your password within 48 hours: {link}", sensitive=True)
    audit(db, admin, "student.invited", "student", student.id)
    db.commit()
    return {"student_id": student.id, "invitation_url": link, "expires_in_hours": 48}


@router.post("/login", response_model=LoginView)
def login(data: Login, db: DB):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    match = passwords.verify(data.password, user.password_hash if user else dummy_password)
    if not match or not can_authenticate(user):
        error(401, "Email or password is incorrect.")
    token = issue_session(db, user)
    db.commit()
    return LoginView(access_token=token, user=user_view(user))


@router.get("/me", response_model=UserView)
def me(actor: Actor):
    return user_view(actor)


@router.post("/logout", status_code=204)
def logout(db: DB, session=Depends(authenticated_session)):
    session[1].revoked = True
    db.commit()


@router.post("/forgot", status_code=202)
def forgot(data: Forgot, db: DB):
    user = db.scalar(select(User).where(User.email == data.email.lower(), User.active).with_for_update())
    if user:
        latest = db.scalar(select(CredentialToken).where(
            CredentialToken.user_id == user.id, CredentialToken.kind == "reset",
        ).order_by(CredentialToken.created_at.desc()).limit(1))
        if not latest or (now() - utc(latest.created_at)).total_seconds() >= 60:
            link = credential_token(db, user, "reset")
            enqueue(db, user.email, "Reset your placement portal password", f"This link expires in 30 minutes: {link}", sensitive=True)
            db.commit()
    return {"message": "If the account exists, a password reset email has been queued."}


@router.post("/reset", status_code=204)
def reset(data: Reset, db: DB):
    token = db.scalar(select(CredentialToken).where(CredentialToken.digest == digest(data.token)))
    if not token:
        error(400, "This password link is invalid or has expired.")
    user = db.scalar(select(User).where(User.id == token.user_id).with_for_update())
    db.refresh(token)
    if not user or not user.active or token.consumed or utc(token.expires_at) <= now():
        error(400, "This password link is invalid or has expired.")
    user.password_hash = passwords.hash(data.password)
    db.execute(update(CredentialToken).where(CredentialToken.user_id == user.id).values(consumed=True))
    db.execute(update(AuthSession).where(AuthSession.user_id == user.id).values(revoked=True))
    audit(db, user, "account.password_reset", "user", user.id)
    db.commit()

