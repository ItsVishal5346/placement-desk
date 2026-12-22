from datetime import date
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from sqlalchemy import func, select, update

from .directory import Limit, Page, Search, like
from .jobs import scoped_job
from ..config import settings
from ..db import now, utc
from ..domain import STAGE_ORDER, TERMINAL, UPCOMING, WITHDRAWABLE, InterviewState, Role, Stage, label
from ..models import ApplicantNote, Application, ApplicationHistory, Company, Interview, Job, Placement, Student, User
from ..schemas import InterviewInput, Note, PlacementInput, StatusUpdate
from ..security import Actor, Admin, Candidate, DB, Recruiter, company_for, error, fetch, student_for
from ..services.events import admins, audit, company_users, notify
from ..views import applicant_view, application_view, interview_view, listing, placement_view, public_columns, student_job_availability

router = APIRouter(tags=["Applications, interviews and placements"])


def campus_date():
    return now().astimezone(ZoneInfo(settings().campus_timezone)).date()


def scope_applications(db, actor, query):
    if actor.role == Role.STUDENT:
        return query.where(Application.student_id == student_for(db, actor).id)
    if actor.role == Role.COMPANY:
        company = company_for(db, actor, approved=True)
        return query.where(Application.job.has(company_id=company.id))
    return query


def scoped_application(db, application_id, actor, lock=False):
    query = scope_applications(db, actor, select(Application).where(Application.id == application_id))
    if lock:
        query = query.with_for_update(of=Application)
    row = db.scalar(query)
    if not row:
        error(404, "Application not found.")
    return row


def record_stage(db, application, actor, status, comment=""):
    application.status = status
    db.add(ApplicationHistory(application_id=application.id, actor_id=actor.id, status=status, comment=comment))
    notify(db, application.student.user_id, f"Application {label(status).lower()}",
           f"{application.job.position} at {application.job.company.name}: {label(status)}.", f"/applications/{application.id}")
    if status != Stage.APPLIED:
        company_users(db, application.job.company_id, f"Application {label(status).lower()}",
                      f"{application.student.user.name} · {application.job.position}", f"/applications/{application.id}")
    if status in TERMINAL:
        db.execute(update(Interview).where(
            Interview.application_id == application.id, Interview.status.in_(UPCOMING),
        ).values(status=InterviewState.CANCELLED))
    audit(db, actor, f"application.{status}", "application", application.id, comment)


@router.post("/jobs/{job_id}/apply", status_code=201)
def apply(job_id: str, db: DB, actor: Candidate):
    job = scoped_job(db, job_id, actor, lock=True)
    student = student_for(db, actor, lock=True)
    if utc(job.deadline) <= now():
        error(409, "The application deadline has passed.")
    eligibility, opted_out, existing = student_job_availability(db, job, student)
    if existing:
        error(409, "You already applied for this job.")
    if opted_out:
        error(409, "Resume consideration for this job before applying.")
    if eligibility.status != "eligible":
        error(422, " ".join(eligibility.reasons))
    application = Application(student=student, job=job)
    db.add(application)
    db.flush()
    record_stage(db, application, actor, Stage.APPLIED)
    title = "New job application"
    body = f"{actor.name} applied for {job.position}."
    href = f"/applications/{application.id}"
    admins(db, title, body, href)
    company_users(db, job.company_id, title, body, href)
    db.commit()
    return application_view(application)


ACTION_STAGES = {
    "review": (Stage.APPLIED, Stage.UNDER_REVIEW),
    "schedule": (Stage.SHORTLISTED, Stage.HR_CONTACTED),
}


@router.get("/applications")
def applications(db: DB, actor: Actor, status: Stage | None = None, job_id: str | None = None,
                 queue: Literal["review", "schedule"] | None = None,
                 company_id: str | None = None, q: Search = "", page: Page = 1, limit: Limit = 20):
    query = scope_applications(db, actor, select(Application)).order_by(Application.created_at.desc(), Application.id)
    if status:
        query = query.where(Application.status == status)
    if queue:
        query = query.where(Application.status.in_(ACTION_STAGES[queue]))
    if job_id:
        query = query.where(Application.job_id == job_id)
    if company_id:
        query = query.where(Application.job.has(company_id=company_id))
    if q:
        query = query.join(Job).where(like(Job.position, q) | Application.student.has(Student.user.has(like(User.name, q))))
    return listing(db, query, page, limit, application_view)


@router.get("/applications/{application_id}")
def application_detail(application_id: str, db: DB, actor: Actor):
    application = scoped_application(db, application_id, actor)
    rows = db.scalars(select(ApplicationHistory).where(ApplicationHistory.application_id == application.id)
                      .order_by(ApplicationHistory.created_at.desc(), ApplicationHistory.id))
    result = {**application_view(application), "history": [public_columns(row, ("actor_id",)) for row in rows]}
    if actor.role != Role.STUDENT:
        notes = db.scalars(select(ApplicantNote).where(ApplicantNote.application_id == application.id)
                           .order_by(ApplicantNote.created_at.desc(), ApplicantNote.id))
        result["applicant"] = applicant_view(db, application)
        result["notes"] = [public_columns(note) for note in notes]
    return result


@router.post("/applications/{application_id}/withdraw")
def withdraw(application_id: str, db: DB, actor: Candidate):
    application = scoped_application(db, application_id, actor, lock=True)
    if application.status not in WITHDRAWABLE:
        error(409, "Only active applications can be withdrawn.")
    record_stage(db, application, actor, Stage.WITHDRAWN, "Withdrawn by student.")
    db.commit()
    return application_view(application)


@router.patch("/applications/{application_id}/status")
def change_status(application_id: str, data: StatusUpdate, db: DB, actor: Recruiter):
    application = scoped_application(db, application_id, actor, lock=True)
    if application.status == data.status:
        return application_view(application)
    if application.status in TERMINAL or data.status in {Stage.APPLIED, Stage.WITHDRAWN}:
        error(409, "This application cannot move to that stage.")
    if data.status == Stage.SELECTED and actor.role != Role.ADMIN:
        error(403, "The placement cell finalizes candidate selections.")
    if data.status in STAGE_ORDER and STAGE_ORDER.index(data.status) <= STAGE_ORDER.index(application.status):
        error(409, "Select a later application stage.")
    if data.status == Stage.INTERVIEW_SCHEDULED and not db.scalar(
        select(Interview.id).where(Interview.application_id == application.id, Interview.status.in_(UPCOMING)).limit(1)
    ):
        error(409, "Schedule an interview from the application first.")
    record_stage(db, application, actor, data.status, data.comment)
    if data.status == Stage.SELECTED:
        placement = db.scalar(select(Placement).where(Placement.application_id == application.id))
        if not placement:
            db.add(Placement(application_id=application.id, offered_ctc_lpa=application.job.ctc_lpa,
                             selection_date=campus_date(), status="selected", remarks=data.comment))
    db.commit()
    return application_view(application)


@router.post("/applications/{application_id}/notes", status_code=201)
def note(application_id: str, data: Note, db: DB, actor: Recruiter):
    application = scoped_application(db, application_id, actor)
    record = ApplicantNote(application_id=application.id, author_id=actor.id, body=data.body)
    db.add(record)
    db.flush()
    audit(db, actor, "application.note_added", "application", application.id)
    db.commit()
    return public_columns(record)


def awaiting_result():
    return (
        (Interview.scheduled_at < now())
        & Interview.status.in_([*UPCOMING, InterviewState.COMPLETED])
        & (func.trim(Interview.result) == "")
        & Interview.application.has(Application.status.not_in(TERMINAL))
    )


@router.get("/interviews")
def interviews(db: DB, actor: Actor, upcoming: bool | None = None, application_id: str | None = None,
               page: Page = 1, limit: Limit = 20, awaiting_result_only: bool = False):
    query = scope_applications(db, actor, select(Interview).join(Application))
    future = (Interview.scheduled_at >= now()) & Interview.status.in_(UPCOMING)
    if upcoming is not None:
        query = query.where(future if upcoming else ~future)
    if awaiting_result_only:
        query = query.where(awaiting_result())
    if application_id:
        query = query.where(Interview.application_id == application_id)
    order = Interview.scheduled_at.asc() if upcoming else Interview.scheduled_at.desc()
    return listing(db, query.order_by(order, Interview.id), page, limit, lambda row: interview_view(row, actor))


def interview_date(data):
    if data.status in UPCOMING and data.scheduled_at <= now():
        error(422, "Schedule the interview for a future date and time.")


def announce_interview(db, interview, actor):
    application = interview.application
    title = f"Interview {label(interview.status).lower()}"
    when = utc(interview.scheduled_at).astimezone(ZoneInfo(settings().campus_timezone))
    body = f"{interview.round_name} for {application.job.position} · {when:%d %b %Y, %H:%M %Z}"
    notify(db, application.student.user_id, title, body, "/interviews")
    company_users(db, application.job.company_id, title, body, "/interviews")
    if actor.role == Role.COMPANY:
        admins(db, title, body, "/interviews")


@router.post("/applications/{application_id}/interviews", status_code=201)
def schedule(application_id: str, data: InterviewInput, db: DB, actor: Recruiter):
    application = scoped_application(db, application_id, actor, lock=True)
    if application.status in TERMINAL:
        error(409, "Interviews require an active application.")
    if data.status != InterviewState.SCHEDULED:
        error(422, "A new interview starts in the scheduled state.")
    interview_date(data)
    interview = Interview(application=application, **data.model_dump())
    db.add(interview)
    db.flush()
    if STAGE_ORDER.index(application.status) < STAGE_ORDER.index(Stage.INTERVIEW_SCHEDULED):
        record_stage(db, application, actor, Stage.INTERVIEW_SCHEDULED)
    announce_interview(db, interview, actor)
    audit(db, actor, "interview.scheduled", "interview", interview.id)
    db.commit()
    return interview_view(interview, actor)


@router.put("/interviews/{interview_id}")
def edit_interview(interview_id: str, data: InterviewInput, db: DB, actor: Recruiter):
    interview = fetch(db, Interview, interview_id)
    application = scoped_application(db, interview.application_id, actor, lock=True)
    db.refresh(interview)
    if data.status in UPCOMING:
        if application.status in TERMINAL:
            error(409, "A closed application cannot have an upcoming interview.")
        interview_date(data)
    when_changed = utc(interview.scheduled_at) != data.scheduled_at
    changed = when_changed or any(getattr(interview, key) != getattr(data, key)
                                  for key in ("round_name", "location", "interview_type", "status"))
    for key, value in data.model_dump().items():
        setattr(interview, key, value)
    if changed:
        if data.status in UPCOMING and (when_changed or data.status == InterviewState.RESCHEDULED):
            interview.status = InterviewState.RESCHEDULED
        announce_interview(db, interview, actor)
    audit(db, actor, "interview.updated", "interview", interview.id)
    db.commit()
    return interview_view(interview, actor)


@router.get("/placements")
def placements(db: DB, actor: Actor, company_id: str | None = None, status: str | None = None, q: Search = "",
               date_from: date | None = None, date_to: date | None = None, page: Page = 1, limit: Limit = 20):
    query = scope_applications(db, actor, select(Placement).join(Application))
    if date_from and date_to and date_from > date_to:
        error(422, "The end date must follow the start date.")
    if date_from:
        query = query.where(Placement.selection_date >= date_from)
    if date_to:
        query = query.where(Placement.selection_date <= date_to)
    if company_id:
        query = query.where(Application.job.has(company_id=company_id))
    if status:
        query = query.where(Placement.status == status)
    if q:
        query = query.join(Job).where(
            like(Job.position, q) | Job.company.has(like(Company.name, q))
            | Application.student.has(like(Student.student_code, q) | Student.user.has(like(User.name, q)))
        )
    return listing(db, query.order_by(Placement.selection_date.desc(), Placement.id), page, limit, placement_view)


@router.patch("/placements/{placement_id}")
def edit_placement(placement_id: str, data: PlacementInput, db: DB, admin: Admin):
    placement = fetch(db, Placement, placement_id, lock=True)
    if (placement.status, data.status) not in {("selected", "offered"), ("accepted", "joined")}:
        error(409, "Refresh the placement. Issue after selection or record joining after acceptance.")
    if data.status == "offered":
        if data.joining_date:
            error(422, "Record joining after acceptance.")
        placement.issued_at = now()
        placement.offered_ctc_lpa = data.offered_ctc_lpa
        placement.remarks = data.remarks
    else:
        placement.joining_date = data.joining_date
        if data.joining_date and data.joining_date > campus_date():
            error(422, "The joining date cannot be in the future.")
    if data.joining_date and data.joining_date < placement.selection_date:
        error(422, "Joining date must be on or after the selection date.")
    if data.status == "joined" and not data.joining_date:
        error(422, "Enter a joining date before marking the student as joined.")
    placement.status = data.status
    notify(db, placement.application.student.user_id, "Offer issued" if data.status == "offered" else "Joining recorded",
           placement.application.job.position, "/placements")
    audit(db, admin, "placement.updated", "placement", placement.id, data.status)
    db.commit()
    return placement_view(placement)

