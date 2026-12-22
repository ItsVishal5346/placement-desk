import csv
from datetime import date
from io import StringIO
from secrets import token_urlsafe
from typing import Literal

from fastapi import APIRouter, Response
from pydantic import AwareDatetime, Field, ValidationError
from sqlalchemy import distinct, func, select

from .auth import create_student
from .directory import academic_values
from .hiring import scoped_application
from .jobs import scoped_job
from ..db import now
from ..domain import Approval, JobState, Role
from ..models import Application, Interview, Job, Placement, Student, User
from ..schemas import Academic, Input, Invite
from ..security import Actor, Admin, Candidate, DB, Recruiter, company_for, credential_token, error, fetch, student_for
from ..services.events import admins, audit, company_users, notify
from ..views import application_view, interview_view, placement_view

router = APIRouter(tags=["Campus"])


class Roster(Input):
    content: str = Field(max_length=250000)
    commit: bool = False


@router.post("/roster")
def roster(data: Roster, db: DB, admin: Admin):
    reader = csv.DictReader(StringIO(data.content.lstrip("\ufeff")), strict=True)
    columns = "student_code,name,email,college,department,degree,passout_year,cgpa,backlogs".split(",")
    try:
        if reader.fieldnames != columns:
            error(422, "Use the column headings from the template in the same order.")
        rows = list(reader)
    except csv.Error:
        error(422, "Check the CSV quoting and delimiters.")
    if not 1 <= len(rows) <= 100:
        error(422, "Include 1 to 100 students per import.")
    codes, emails = set(), set()
    preview = []
    for row in rows:
        if None in row or any(not (v or "").strip() for v in row.values()):
            error(422, f"Missing or extra fields on record {len(preview) + 1}.")
        try:
            invite = Invite(**{k: row[k] for k in columns[:3]})
            academic = Academic(**{k: row[k] for k in columns[3:]})
        except ValidationError as exc:
            issue = exc.errors()[0]
            error(422, f"Record {len(preview) + 1} · {issue['loc'][0]} · {issue['msg']}")
        code, email = invite.student_code.upper(), invite.email.lower()
        duplicate = code in codes or email in emails or bool(
            db.scalar(select(Student.id).where(Student.student_code == code))
            or db.scalar(select(User.id).where(User.email == email)))
        codes.add(code)
        emails.add(email)
        preview.append(dict(student_code=code, email=email, name=invite.name,
                            academics=academic.model_dump(), duplicate=duplicate))
    if data.commit:
        if any(row["duplicate"] for row in preview):
            error(409, "Remove duplicate IDs or emails and preview again.")
        for row in preview:
            user, student = create_student(db, row["email"], row["name"], row["student_code"],
                                           token_urlsafe(), Approval.APPROVED)
            for key, value in row["academics"].items():
                setattr(student.academics, key, value)
            row["id"] = student.id
            row["link"] = credential_token(db, user, "invite")
            audit(db, admin, "student.imported", "student", student.id)
        db.commit()
    return preview


class Correction(Input):
    reason: str = Field(min_length=3, max_length=500)


@router.post("/academics/correction")
def correction(data: Correction, db: DB, actor: Candidate):
    student = student_for(db, actor, lock=True)
    if not student.academic_verified or student.correction:
        error(409, "Check your current verification and request status.")
    student.correction = data.reason
    admins(db, "Academic correction requested", student.user.name, f"/students/{student.id}?tab=academics")
    db.commit()
    return {"requested": True}


@router.post("/academics/{student_id}/verify")
def verify(student_id: str, data: Academic, db: DB, admin: Admin):
    student = fetch(db, Student, student_id, lock=True)
    if data != academic_values(student):
        error(409, "The academic record changed. Refresh and review it again.")
    if not (data.college and data.department and (data.degree or data.qualification) and data.passout_year
            and data.backlogs is not None and (data.cgpa is not None or data.percentage is not None)):
        error(422, "Complete college, department, degree, graduation year, marks and backlogs first.")
    student.academic_verified = True
    student.correction = ""
    audit(db, admin, "academics.verified", "student", student.id)
    notify(db, student.user_id, "Academics verified", "Review your verified details.", "/profile?tab=academics")
    db.commit()
    return {"verified": True}


class Drive(Input):
    drive_at: AwareDatetime
    venue: str = Field(min_length=2, max_length=500)


@router.put("/drives/{job_id}")
def schedule_drive(job_id: str, data: Drive, db: DB, admin: Admin):
    job = scoped_job(db, job_id, admin, lock=True)
    if job.status != JobState.PUBLISHED or data.drive_at <= now():
        error(422, "Choose a published opening and a future drive date.")
    job.drive_at, job.venue = data.drive_at, data.venue
    audit(db, admin, "drive.scheduled", "job", job.id)
    db.commit()
    return {"scheduled": True}


@router.get("/drives/{job_id}")
def drive(job_id: str, db: DB, actor: Actor):
    if actor.role == Role.COMPANY:
        company_for(db, actor, approved=True)
    job = scoped_job(db, job_id, actor)
    query = select(Application).where(Application.job_id == job.id)
    if actor.role == Role.STUDENT:
        query = query.where(Application.student_id == student_for(db, actor).id)
    rounds = select(Interview).where(Interview.application_id.in_(query.with_only_columns(Application.id)))
    return {"applicants": [application_view(a) for a in db.scalars(query.order_by(Application.created_at))],
            "rounds": [interview_view(i, actor) for i in db.scalars(rounds.order_by(Interview.scheduled_at))]}


@router.patch("/attendance/{application_id}")
def attendance(application_id: str, value: Literal["present", "absent", "excused"], db: DB, actor: Recruiter):
    application = scoped_application(db, application_id, actor, lock=True)
    if not application.job.drive_at or application.status == "withdrawn":
        error(409, "Attendance requires a scheduled drive and a participating candidate.")
    application.attendance = value
    audit(db, actor, "drive.attendance", "application", application.id, value)
    db.commit()
    return {"attendance": value}


@router.post("/placements/{placement_id}/decision")
def decide(placement_id: str, decision: Literal["accepted", "declined"], db: DB, actor: Candidate):
    student = student_for(db, actor)
    placement = fetch(db, Placement, placement_id, lock=True)
    if placement.application.student_id != student.id:
        error(404, "Offer not found.")
    if placement.status != "offered":
        error(409, "Only an open offer can receive a decision.")
    placement.status, placement.decided_at = decision, now()
    job = placement.application.job
    audit(db, actor, "offer." + decision, "placement", placement.id)
    company_users(db, job.company_id, "Offer " + decision, actor.name, "/placements")
    admins(db, "Offer " + decision, actor.name, "/placements")
    db.commit()
    return placement_view(placement)


@router.get("/reports/outcomes")
def outcomes(db: DB, admin: Admin, company_id: str = "", status: str = "",
             date_from: date | None = None, date_to: date | None = None, export: bool = False):
    if date_from and date_to and date_from > date_to:
        error(422, "The report end date must follow the start date.")
    query = select(func.count(Application.id), func.count(Placement.id),
                   func.count(distinct(Placement.application_id)).filter(Placement.status != "selected"),
                   func.count(distinct(Application.student_id)).filter(Placement.id.is_not(None)),
                   func.count(Placement.id).filter(Placement.status.in_(["accepted", "joined"])),
                   func.count(distinct(Application.student_id)).filter(Placement.status == "joined")
                   ).select_from(Application).join(Job).outerjoin(Placement)
    if company_id:
        query = query.where(Job.company_id == company_id)
    if status:
        query = query.where(Placement.status == status)
    if date_from:
        query = query.where(Placement.selection_date >= date_from)
    if date_to:
        query = query.where(Placement.selection_date <= date_to)
    headings = ["Applications", "Selections", "Offers issued", "Unique selected", "Accepted incl. joined", "Students joined"]
    values = db.execute(query).one()
    if export:
        stream = StringIO()
        csv.writer(stream).writerows([headings, values])
        return Response(stream.getvalue(), media_type="text/csv")
    return dict(zip(headings, values))
