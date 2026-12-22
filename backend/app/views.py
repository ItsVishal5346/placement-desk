from fastapi.encoders import jsonable_encoder
from sqlalchemy import func, inspect, select

from .db import now, utc
from .domain import Approval, JobState, Role
from .models import Application, JobOptOut, UploadedFile
from .schemas import EligibilityView, MediaView, UserView
from .services.eligibility import completion, evaluate, required_profile


def public_columns(record, omit=()):
    mapper = inspect(type(record))
    fields = {field.key: getattr(record, field.key) for field in mapper.column_attrs if field.key not in omit}
    for key, value in fields.items():
        if hasattr(value, "tzinfo"):
            fields[key] = utc(value)
    return jsonable_encoder(fields)


def paginate(db, query, page, limit):
    count = db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    return db.scalars(query.offset((page - 1) * limit).limit(limit)).all(), count


def listing(db, query, page, limit, serialize):
    rows, count = paginate(db, query, page, limit)
    return {"items": [serialize(row) for row in rows], "total": count, "page": page, "limit": limit}


def media(db, **owner):
    return [MediaView.model_validate(file) for file in db.scalars(
        select(UploadedFile).filter_by(**owner).order_by(UploadedFile.created_at.desc())
    )]


def user_view(user):
    view = UserView.model_validate(user)
    return view.model_copy(update={"created_at": utc(view.created_at)})


def student_view(db, student):
    files = media(db, student_id=student.id)
    kinds = {file.kind for file in files}
    return {
        **public_columns(student), "user": user_view(student.user), "files": files,
        "academics": public_columns(student.academics, ("id", "student_id", "created_at")) if student.academics else {},
        "skills": [public_columns(item, ("id", "student_id", "created_at")) for item in student.skills],
        "projects": [public_columns(item, ("id", "student_id", "created_at")) for item in student.projects],
        "certifications": [public_columns(item, ("id", "student_id", "created_at")) for item in student.certifications],
        "completion": completion(student, "resume" in kinds, "student_photo" in kinds),
        "required_missing": required_profile(student),
    }


def company_view(db, company):
    return {**public_columns(company), "files": media(db, company_id=company.id)}


def student_job_availability(db, job, student):
    eligibility = evaluate(student, job.criteria)
    if utc(job.deadline) <= now():
        eligibility = EligibilityView(status="not_eligible", reasons=["Applications are closed."],
                                      preferred_matches=eligibility.preferred_matches)
    opted_out = db.scalar(select(JobOptOut.id).where(JobOptOut.job_id == job.id, JobOptOut.student_id == student.id))
    application = db.scalar(select(Application).where(Application.job_id == job.id, Application.student_id == student.id))
    return eligibility, bool(opted_out), application


def job_view(db, job, student=None):
    data = public_columns(job, ("review_note",) if student else ())
    data.update(company_name=job.company.name, criteria=public_columns(job.criteria, ("id", "job_id", "created_at")),
                accepting_applications=job.status == JobState.PUBLISHED and utc(job.deadline) > now()
                and not job.company.archived and job.company.approval == Approval.APPROVED)
    if student:
        eligibility, opted_out, application = student_job_availability(db, job, student)
        data.update(eligibility=eligibility, opted_out=opted_out, application_id=application.id if application else None)
    return data


def application_view(application):
    return {
        **public_columns(application), "student_name": application.student.user.name,
        "student_code": application.student.student_code, "position": application.job.position,
        "company_name": application.job.company.name, "company_id": application.job.company_id,
    }


def applicant_view(db, application):
    student = application.student
    academic = student.academics
    return {
        "name": student.user.name, "academic": public_columns(academic, ("id", "student_id", "created_at", "history")) if academic else {},
        "city": student.city, "domain": student.domain,
        "experience": student.experience, "experience_months": student.experience_months,
        "skills": [skill.name for skill in student.skills],
        "resume": next((file for file in media(db, student_id=student.id) if file.kind == "resume"), None),
    }


def interview_view(interview, actor):
    private = ("feedback", "hr_comments") if actor.role == Role.STUDENT else ()
    return {**application_view(interview.application), **public_columns(interview, private),
            "application_status": interview.application.status}


def placement_view(placement):
    return {**application_view(placement.application), **public_columns(placement),
            "application_status": placement.application.status}


def visit_view(db, visit):
    return {**public_columns(visit), "company_name": visit.company.name, "files": media(db, visit_id=visit.id)}

