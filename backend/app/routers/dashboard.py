from collections import Counter
from datetime import datetime, time, timedelta, UTC
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from sqlalchemy import distinct, extract, func, select

from .hiring import ACTION_STAGES, awaiting_result, campus_date
from .jobs import ready_to_publish
from ..config import settings
from ..db import now
from ..domain import Approval, JobState, Role, Stage, TERMINAL, UPCOMING
from ..models import Application, AuditLog, Company, Interview, Job, JobOptOut, Notification, Placement, Student, StudentAcademic, User
from ..security import Actor, DB, company_for, student_for
from ..services.eligibility import evaluate
from ..views import application_view, company_view, interview_view, job_view, placement_view, public_columns, student_view

router = APIRouter(tags=["Dashboard"])


def count(db, model, *conditions, column=None):
    return db.scalar(select(func.count() if column is None else func.count(distinct(column))).select_from(model).where(*conditions))


def totals(db, query):
    return [{"name": str(name), "value": value} for name, value in db.execute(query)]


def upcoming(db, actor, *conditions):
    rows = db.scalars(select(Interview).join(Application).where(
        Interview.status.in_(UPCOMING), Interview.scheduled_at >= now(), *conditions,
    ).order_by(Interview.scheduled_at).limit(6))
    return [interview_view(row, actor) for row in rows]


def recent_notifications(db, actor):
    return [public_columns(row) for row in db.scalars(select(Notification).where(
        Notification.user_id == actor.id,
    ).order_by(Notification.created_at.desc()).limit(5))]


def student_dashboard(db, actor):
    student = student_for(db, actor)
    profile = student_view(db, student)
    published_jobs = list(db.scalars(select(Job).join(Company).where(
        Job.status == JobState.PUBLISHED, Job.deadline > now(), Company.approval == Approval.APPROVED, ~Company.archived,
    ).order_by(Job.deadline, Job.id)))
    skipped = set(db.scalars(select(JobOptOut.job_id).where(JobOptOut.student_id == student.id)))
    applied = set(db.scalars(select(Application.job_id).where(Application.student_id == student.id)))
    eligible = [job for job in published_jobs if job.id not in skipped and evaluate(student, job.criteria).status == "eligible"]
    stages = Counter(db.scalars(select(Application.status).where(Application.student_id == student.id)))
    recent = db.scalars(select(Application).where(Application.student_id == student.id)
                        .order_by(Application.created_at.desc(), Application.id).limit(5))
    return {
        "applications": [application_view(row) for row in recent],
        "placements": [placement_view(row) for row in db.scalars(select(Placement).join(Application).where(
            Application.student_id == student.id, Placement.status == "offered"))],
        "metrics": {"available_jobs": len(published_jobs), "eligible_jobs": len(eligible),
                    "applications": sum(stages.values()), "shortlisted": stages[Stage.SHORTLISTED],
                    "selected": stages[Stage.SELECTED], "rejected": stages[Stage.REJECTED], "profile_completion": profile["completion"]},
        "profile": profile, "recommended": [job_view(db, job, student) for job in [job for job in eligible if job.id not in applied][:5]],
        "interviews": upcoming(db, actor, Application.student_id == student.id), "notifications": recent_notifications(db, actor),
    }


def company_dashboard(db, actor):
    company = company_for(db, actor)
    company_scope = Application.job.has(company_id=company.id)
    job_scope = Job.company_id == company.id
    interview_scope = Interview.application.has(company_scope)
    stages = dict(db.execute(select(Application.status, func.count()).where(company_scope)
                             .group_by(Application.status)).all())
    recent = db.scalars(select(Application).where(company_scope).order_by(Application.created_at.desc()).limit(6))
    hires = db.scalars(select(Placement).join(Application).where(company_scope)
                       .order_by(Placement.selection_date.desc(), Placement.id).limit(5))
    return {
        "profile": company_view(db, company),
        "stages": [{"name": stage, "value": stages.get(stage, 0)} for stage in Stage],
        "metrics": {"job_openings": count(db, Job, job_scope), "active_jobs": count(db, Job, job_scope,
                    Job.status == JobState.PUBLISHED, Job.deadline > now()),
                    "applications": sum(stages.values()),
                    **{key: sum(stages.get(stage, 0) for stage in group) for key, group in ACTION_STAGES.items()},
                    "shortlisted": stages.get(Stage.SHORTLISTED, 0),
                    "upcoming_interviews": count(db, Interview, interview_scope, Interview.scheduled_at >= now(), Interview.status.in_(UPCOMING)),
                    "selected": count(db, Application, company_scope, Application.status == Stage.SELECTED,
                                      column=Application.student_id)},
        "applications": [application_view(row) for row in recent],
        "placements": [placement_view(row) for row in hires],
        "interviews": upcoming(db, actor, company_scope), "notifications": recent_notifications(db, actor),
    }


def placement_trend(db, day):
    months = [(n // 12, n % 12 + 1) for n in range(day.year * 12 + day.month - 6, day.year * 12 + day.month)]
    first = datetime(*months[0], 1).date()
    year = extract("year", Placement.selection_date)
    month = extract("month", Placement.selection_date)
    query = select(year, month, func.count()).where(Placement.selection_date >= first).group_by(year, month)
    counts = {(int(y), int(m)): value for y, m, value in db.execute(query)}
    return [{"name": datetime(y, m, 1).strftime("%b"), "value": counts.get((y, m), 0)} for y, m in months]


def admin_dashboard(db, actor):
    zone = ZoneInfo(settings().campus_timezone)
    today = campus_date()
    start = datetime.combine(today, time.min, zone).astimezone(UTC)
    end = datetime.combine(today + timedelta(days=1), time.min, zone).astimezone(UTC)
    placed = select(func.count(distinct(Application.student_id))).select_from(Placement).join(Application)
    by_company = select(Company.name, func.count(Placement.id)).select_from(Placement).join(Application).join(Job).join(
        Company, Job.company_id == Company.id,
    ).group_by(Company.id, Company.name).order_by(func.count(Placement.id).desc(), Company.name).limit(10)
    by_department = select(StudentAcademic.department, func.count(distinct(StudentAcademic.student_id))).select_from(
        Placement,
    ).join(Application).join(StudentAcademic, Application.student_id == StudentAcademic.student_id).group_by(
        StudentAcademic.department,
    ).order_by(func.count(distinct(StudentAcademic.student_id)).desc(), StudentAcademic.department).limit(10)
    return {
        "metrics": {"students": count(db, Student), "companies": count(db, Company, ~Company.archived),
                    "pending_students": count(db, Student, Student.user.has(approval=Approval.PENDING)),
                    "pending_companies": count(db, Company, ~Company.archived, Company.approval == Approval.PENDING),
                    "publishable": count(db, Job, ready_to_publish()),
                    "awaiting_results": count(db, Interview, awaiting_result()),
                    "pending_jobs": count(db, Job, Job.status == JobState.PENDING),
                    "job_openings": count(db, Job), "applications": count(db, Application),
                    "students_in_process": count(db, Application, Application.status.not_in(TERMINAL), column=Application.student_id),
                    "shortlisted": count(db, Application, Application.status == Stage.SHORTLISTED, column=Application.student_id),
                    "placed_students": db.scalar(placed),
                    "rejected": count(db, Application, Application.status == Stage.REJECTED),
                    "jobs_today": count(db, Job, Job.published_at >= start, Job.published_at < end),
                    "registrations_today": count(db, User, User.role != Role.ADMIN, User.created_at >= start, User.created_at < end),
                    "upcoming_interviews": count(db, Interview, Interview.status.in_(UPCOMING), Interview.scheduled_at >= now())},
        "trend": placement_trend(db, today),
        "stages": totals(db, select(Application.status, func.count()).group_by(Application.status).order_by(Application.status)),
        "company_placements": totals(db, by_company), "department_placements": totals(db, by_department),
        "jobs": [job_view(db, job) for job in db.scalars(select(Job).where(Job.published_at.is_not(None))
                 .order_by(Job.published_at.desc(), Job.id).limit(5))],
        "company_registrations": [
            {"id": company.id, "name": company.name, "approval": company.approval, "created_at": public_columns(company)["created_at"]}
            for company in db.scalars(select(Company).where(~Company.archived).order_by(Company.created_at.desc(), Company.id).limit(5))
        ],
        "students": [{"id": student.id, "name": student.user.name, "approval": student.user.approval, "created_at": public_columns(student)["created_at"]}
                     for student in db.scalars(select(Student).order_by(Student.created_at.desc()).limit(5))],
        "applications": [application_view(row) for row in db.scalars(select(Application).order_by(Application.created_at.desc()).limit(6))],
        "interviews": upcoming(db, actor),
        "activity": [public_columns(row) for row in db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(7))],
    }


@router.get("/dashboard")
def dashboard(db: DB, actor: Actor):
    if actor.role == Role.STUDENT:
        return student_dashboard(db, actor)
    if actor.role == Role.COMPANY:
        return company_dashboard(db, actor)
    return admin_dashboard(db, actor)

