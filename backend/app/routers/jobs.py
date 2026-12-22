from typing import Literal

from fastapi import APIRouter
from sqlalchemy import or_, select

from .directory import Limit, Page, Search, like
from ..db import now, utc
from ..domain import Approval, JobState, Role
from ..models import Application, Company, Job, JobCriteria, JobOptOut, Student, User
from ..schemas import JobInput, Review, Toggle
from ..security import Actor, Admin, Candidate, DB, Recruiter, company_for, error, fetch, student_for
from ..services.eligibility import evaluate
from ..services.events import admins, audit, company_users, notify
from ..views import job_view, listing, paginate, student_view

router = APIRouter(prefix="/jobs", tags=["Jobs and eligibility"])


def scoped_job(db, job_id, actor, lock=False):
    job = fetch(db, Job, job_id)
    if actor.role == Role.COMPANY and company_for(db, actor).id != job.company_id:
        error(404, "Job not found.")
    if lock:
        read_company_for_job_change(db, job.company_id)
        job = fetch(db, Job, job_id, lock=True)
    if actor.role == Role.STUDENT and (
        job.status != JobState.PUBLISHED or job.company.archived or job.company.approval != Approval.APPROVED
    ):
        error(404, "Job not found.")
    return job


def read_company_for_job_change(db, company_id):
    # Company archival and job writes take locks in company-first order.
    return db.scalar(select(Company).where(Company.id == company_id).with_for_update(read=True, of=Company)
                     .execution_options(populate_existing=True))


def valid_company(company):
    if company.archived or company.approval != Approval.APPROVED:
        error(409, "Select an approved, active company.")


def job_values(data):
    if data.deadline <= now():
        error(422, "The application deadline must be in the future.")
    return data.model_dump(exclude={"company_id", "criteria"})


def ready_to_publish():
    return (Job.status == JobState.APPROVED) & (Job.deadline > now()) & Job.company.has(
        (Company.approval == Approval.APPROVED) & ~Company.archived
    )


@router.get("")
def jobs(db: DB, actor: Actor, q: Search = "", company: Search = "", position: Search = "",
         location: Search = "", domain: Search = "", skill: Search = "", qualification: Search = "",
         employment_type: Search = "", min_ctc: float | None = None, status: JobState | None = None,
         company_id: str | None = None, page: Page = 1, limit: Limit = 20, eligible_only: bool = False,
         active_only: bool = False, publishable: bool = False):
    query = select(Job).join(Company).join(JobCriteria).order_by(Job.created_at.desc(), Job.id)
    student = None
    if actor.role == Role.STUDENT:
        student = student_for(db, actor)
        query = query.where(Job.status == JobState.PUBLISHED, Job.deadline > now(), Company.approval == Approval.APPROVED,
                            ~Company.archived)
    elif actor.role == Role.COMPANY:
        query = query.where(Job.company_id == company_for(db, actor).id)
    if status and actor.role != Role.STUDENT:
        query = query.where(Job.status == status)
    if publishable:
        query = query.where(ready_to_publish())
    if active_only and actor.role != Role.STUDENT:
        query = query.where(Job.status == JobState.PUBLISHED, Job.deadline > now())
    if company_id:
        query = query.where(Job.company_id == company_id)
    if q:
        query = query.where(or_(like(Job.position, q), like(Company.name, q), like(Job.domain, q), like(Job.location, q)))
    for column, value in ((Company.name, company), (Job.position, position), (Job.location, location),
                          (Job.domain, domain), (JobCriteria.qualifications, qualification), (Job.employment_type, employment_type)):
        if value:
            query = query.where(like(column, value))
    if skill:
        query = query.where(or_(like(JobCriteria.required_skills, skill), like(JobCriteria.preferred_skills, skill)))
    if min_ctc is not None:
        query = query.where(Job.ctc_lpa >= min_ctc)
    if student and eligible_only:
        skipped = select(JobOptOut.job_id).where(JobOptOut.student_id == student.id)
        candidates = db.scalars(query.where(Job.id.not_in(skipped)).execution_options(yield_per=100))
        offset, total, items = (page - 1) * limit, 0, []
        for candidate in candidates:
            if evaluate(student, candidate.criteria).status == "eligible":
                if offset <= total < offset + limit:
                    items.append(job_view(db, candidate, student))
                total += 1
        return {"items": items, "total": total, "page": page, "limit": limit}
    return listing(db, query, page, limit, lambda row: job_view(db, row, student))


@router.post("", status_code=201)
def create_job(data: JobInput, db: DB, actor: Recruiter):
    if actor.role == Role.COMPANY:
        company = company_for(db, actor, approved=True)
        if data.company_id and data.company_id != company.id:
            error(403, "You can post for your own company only.")
    else:
        company = fetch(db, Company, data.company_id or "")
    company = read_company_for_job_change(db, company.id)
    valid_company(company)
    job = Job(company_id=company.id, **job_values(data), criteria=JobCriteria(**data.criteria.model_dump()))
    db.add(job)
    db.flush()
    if actor.role == Role.COMPANY:
        admins(db, "New job requirement", f"{company.name} submitted {job.position} for review.", f"/jobs/{job.id}")
    audit(db, actor, "job.submitted", "job", job.id)
    db.commit()
    return job_view(db, job)


@router.get("/{job_id}")
def get_job(job_id: str, db: DB, actor: Actor):
    job = scoped_job(db, job_id, actor)
    return job_view(db, job, student_for(db, actor) if actor.role == Role.STUDENT else None)


@router.put("/{job_id}")
def update_job(job_id: str, data: JobInput, db: DB, actor: Recruiter):
    job = scoped_job(db, job_id, actor, lock=True)
    if actor.role == Role.COMPANY:
        company_for(db, actor, approved=True)
    if job.status not in (JobState.PENDING, JobState.REJECTED, JobState.APPROVED):
        error(409, "Published or closed requirements must be reposted as a new opening.")
    if data.company_id and data.company_id != job.company_id:
        error(409, "A job requirement is tied to its original company.")
    for key, value in job_values(data).items():
        setattr(job, key, value)
    for key, value in data.criteria.model_dump().items():
        setattr(job.criteria, key, value)
    job.status = JobState.PENDING
    job.review_note = ""
    if actor.role == Role.COMPANY:
        admins(db, "Job requirement updated", f"{job.company.name} updated {job.position}.", f"/jobs/{job.id}")
    audit(db, actor, "job.updated", "job", job.id)
    db.commit()
    return job_view(db, job)


@router.patch("/{job_id}/review")
def review_job(job_id: str, data: Review, db: DB, admin: Admin):
    job = scoped_job(db, job_id, admin, lock=True)
    allowed = {
        JobState.PENDING: {JobState.APPROVED, JobState.REJECTED},
        JobState.APPROVED: {JobState.PUBLISHED, JobState.REJECTED},
        JobState.PUBLISHED: {JobState.CLOSED},
    }
    if data.status not in allowed.get(job.status, set()):
        error(409, "This job cannot move to the requested status.")
    if data.status in {JobState.APPROVED, JobState.PUBLISHED}:
        valid_company(job.company)
        if utc(job.deadline) <= now():
            error(409, "Update the deadline before approving or publishing this job.")
    job.status = data.status
    job.review_note = data.note
    if data.status == JobState.PUBLISHED:
        job.published_at = now()
        candidates = db.scalars(select(Student).join(User).where(
            User.role == Role.STUDENT, User.approval == Approval.APPROVED, User.active,
            Student.placement_enabled, ~Student.opted_out,
        ).execution_options(yield_per=100))
        for student in candidates:
            if evaluate(student, job.criteria).status == "eligible":
                notify(db, student.user_id, "New eligible opening", f"{job.position} at {job.company.name} is open.",
                       f"/jobs/{job.id}")
    company_users(db, job.company_id, f"Job {data.status}", data.note or
                  f"{job.position} was {data.status}.", f"/jobs/{job.id}")
    audit(db, admin, f"job.{data.status}", "job", job.id, data.note)
    db.commit()
    return job_view(db, job)


@router.get("/{job_id}/eligible-students")
def job_candidates(job_id: str, db: DB, _: Admin, q: Search = "", page: Page = 1, limit: Limit = 20,
                   eligibility: Literal["eligible", "not_eligible", "pending_information"] | None = None):
    job = fetch(db, Job, job_id)
    query = select(Student).join(User).where(User.role == Role.STUDENT).order_by(User.name, Student.id)
    if q:
        query = query.where(or_(like(User.name, q), like(Student.student_code, q)))
    if not eligibility:
        rows, count = paginate(db, query, page, limit)
        items = [{**student_view(db, student), "eligibility": evaluate(student, job.criteria)} for student in rows]
    else:
        items, count = [], 0
        offset = (page - 1) * limit
        for student in db.scalars(query.execution_options(yield_per=100)):
            result = evaluate(student, job.criteria)
            if result.status == eligibility:
                if offset <= count < offset + limit:
                    items.append({**student_view(db, student), "eligibility": result})
                count += 1
    return {"items": items, "total": count, "page": page, "limit": limit}


@router.patch("/{job_id}/opt-out")
def job_opt_out(job_id: str, data: Toggle, db: DB, actor: Candidate):
    job = scoped_job(db, job_id, actor)
    student = student_for(db, actor, lock=True)
    opted = db.scalar(select(JobOptOut).where(JobOptOut.student_id == student.id, JobOptOut.job_id == job.id))
    if data.enabled and db.scalar(select(Application.id).where(Application.student_id == student.id, Application.job_id == job.id)):
        error(409, "Withdraw your current application from the Applications page.")
    if data.enabled and not opted:
        db.add(JobOptOut(student_id=student.id, job_id=job.id))
    elif not data.enabled and opted:
        db.delete(opted)
    db.commit()
    return job_view(db, job, student)

