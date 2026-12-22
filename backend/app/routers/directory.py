from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import or_, select, update

from ..domain import Approval, JobState, Role
from ..models import AuthSession, Company, CompanyUser, Job, Student, StudentAcademic, StudentCertification, StudentProject, StudentSkill, User, uid
from ..schemas import Academic, ApprovalUpdate, CompanyInput, Profile, RoleUpdate, Toggle
from ..security import Actor, Admin, Candidate, DB, company_for, error, fetch, student_for
from ..services.events import audit, company_users, notify
from ..views import company_view, listing, student_view, user_view

router = APIRouter(tags=["Student and company directory"])
Page = Annotated[int, Query(ge=1)]
Limit = Annotated[int, Query(ge=1, le=100)]
Search = Annotated[str, Query(max_length=150)]


def like(column, q):
    return column.icontains(q, autoescape=True)


def academic_values(student):
    return Academic.model_validate(student.academics, from_attributes=True) if student.academics else Academic()


def save_profile(db, student, data, officer=False):
    if student.academic_verified and academic_values(student) != data.academics:
        if not officer:
            error(409, "Verified marks are locked. Request a correction from the placement officer.")
        student.academic_verified = False
    values = data.model_dump(exclude={"name", "academics", "skills", "projects", "certifications"})
    for key, value in values.items():
        setattr(student, key, value)
    student.user.name = data.name
    if not student.academics:
        student.academics = StudentAcademic()
    for key, value in data.academics.model_dump().items():
        setattr(student.academics, key, value)
    student.skills.clear()
    db.flush()
    seen = set()
    for skill in data.skills:
        key = (skill.kind, skill.name.casefold())
        if key not in seen:
            student.skills.append(StudentSkill(**skill.model_dump()))
            seen.add(key)
    student.projects = [StudentProject(**project.model_dump()) for project in data.projects]
    student.certifications = [StudentCertification(**cert.model_dump()) for cert in data.certifications]


@router.get("/students/me")
def my_profile(db: DB, actor: Candidate):
    return student_view(db, student_for(db, actor))


@router.put("/students/me")
def edit_my_profile(data: Profile, db: DB, actor: Candidate):
    student = student_for(db, actor, lock=True)
    save_profile(db, student, data)
    db.commit()
    return student_view(db, student)


@router.patch("/students/me/opt-out")
def placement_opt_out(data: Toggle, db: DB, actor: Candidate):
    student = student_for(db, actor, lock=True)
    student.opted_out = data.enabled
    audit(db, actor, "student.opt_out_changed", "student", student.id, str(data.enabled))
    db.commit()
    return student_view(db, student)


@router.get("/students")
def students(db: DB, _: Admin, q: Search = "", approval: Approval | None = None,
             department: Search = "", passout_year: int | None = None, page: Page = 1, limit: Limit = 20):
    query = select(Student).join(User).order_by(Student.created_at.desc(), Student.id)
    if q:
        query = query.where(or_(like(User.name, q), like(User.email, q), like(Student.student_code, q)))
    if approval:
        query = query.where(User.approval == approval)
    if department or passout_year:
        query = query.join(StudentAcademic)
        if department:
            query = query.where(like(StudentAcademic.department, department))
        if passout_year:
            query = query.where(StudentAcademic.passout_year == passout_year)
    return listing(db, query, page, limit, lambda row: student_view(db, row))


@router.get("/students/{student_id}")
def get_student(student_id: str, db: DB, _: Admin):
    return student_view(db, fetch(db, Student, student_id))


@router.put("/students/{student_id}")
def update_student(student_id: str, data: Profile, db: DB, admin: Admin):
    student = fetch(db, Student, student_id, lock=True)
    save_profile(db, student, data, officer=True)
    audit(db, admin, "student.profile_updated", "student", student.id)
    db.commit()
    return student_view(db, student)


@router.patch("/students/{student_id}/approval")
def student_approval(student_id: str, data: ApprovalUpdate, db: DB, admin: Admin):
    student = fetch(db, Student, student_id, lock=True)
    if student.user.role != Role.STUDENT:
        error(409, "The account must have the student role.")
    if student.user.approval != data.approval:
        student.user.approval = data.approval
        notify(db, student.user_id, f"Student registration {data.approval}", data.note or
               f"Your placement registration was {data.approval}.", "/profile")
        audit(db, admin, f"student.{data.approval}", "student", student.id, data.note)
        db.commit()
    return student_view(db, student)


@router.patch("/students/{student_id}/placement")
def student_placement(student_id: str, data: Toggle, db: DB, admin: Admin):
    student = fetch(db, Student, student_id, lock=True)
    student.placement_enabled = data.enabled
    audit(db, admin, "student.placement_changed", "student", student.id, str(data.enabled))
    db.commit()
    return student_view(db, student)


@router.get("/companies/me")
def my_company(db: DB, actor: Actor):
    return company_view(db, company_for(db, actor))


@router.put("/companies/me")
def edit_my_company(data: CompanyInput, db: DB, actor: Actor):
    company = company_for(db, actor)
    for key, value in data.model_dump().items():
        setattr(company, key, value)
    audit(db, actor, "company.updated", "company", company.id)
    db.commit()
    return company_view(db, company)


@router.get("/companies")
def companies(db: DB, _: Admin, q: Search = "", approval: Approval | None = None,
              archived: bool = False, page: Page = 1, limit: Limit = 20):
    query = select(Company).where(Company.archived == archived).order_by(Company.name, Company.id)
    if q:
        query = query.where(or_(like(Company.name, q), like(Company.domain, q), like(Company.location, q)))
    if approval:
        query = query.where(Company.approval == approval)
    return listing(db, query, page, limit, lambda row: company_view(db, row))


@router.post("/companies", status_code=201)
def add_company(data: CompanyInput, db: DB, admin: Admin):
    company = Company(**data.model_dump(), company_code=f"CO-{uid()[:10].upper()}", approval=Approval.APPROVED)
    db.add(company)
    db.flush()
    audit(db, admin, "company.created", "company", company.id)
    db.commit()
    return company_view(db, company)


@router.get("/companies/{company_id}")
def get_company(company_id: str, db: DB, _: Admin):
    return company_view(db, fetch(db, Company, company_id))


@router.put("/companies/{company_id}")
def update_company(company_id: str, data: CompanyInput, db: DB, admin: Admin):
    company = fetch(db, Company, company_id, lock=True)
    for key, value in data.model_dump().items():
        setattr(company, key, value)
    audit(db, admin, "company.updated", "company", company.id)
    db.commit()
    return company_view(db, company)


@router.patch("/companies/{company_id}/approval")
def company_approval(company_id: str, data: ApprovalUpdate, db: DB, admin: Admin):
    company = fetch(db, Company, company_id, lock=True)
    if company.archived:
        error(409, "Archived companies cannot be reviewed.")
    if company.approval != data.approval:
        company.approval = data.approval
        account_ids = select(CompanyUser.user_id).where(CompanyUser.company_id == company.id)
        db.execute(update(User).where(User.id.in_(account_ids), User.role == Role.COMPANY).values(approval=data.approval))
        if data.approval == Approval.REJECTED:
            db.execute(update(Job).where(Job.company_id == company.id, Job.status == JobState.PUBLISHED).values(status=JobState.CLOSED))
        company_users(db, company.id, f"Company registration {data.approval}", data.note or
                      f"Your company registration was {data.approval}.", "/company-profile")
        audit(db, admin, f"company.{data.approval}", "company", company.id, data.note)
        db.commit()
    return company_view(db, company)


@router.delete("/companies/{company_id}", status_code=204)
def archive_company(company_id: str, db: DB, admin: Admin):
    company = fetch(db, Company, company_id, lock=True)
    if not company.archived:
        company.archived = True
        db.execute(update(Job).where(Job.company_id == company.id, Job.status == JobState.PUBLISHED).values(status=JobState.CLOSED))
        audit(db, admin, "company.archived", "company", company.id)
        db.commit()


@router.get("/users")
def users(db: DB, _: Admin, q: Search = "", role: Role | None = None, page: Page = 1, limit: Limit = 20):
    query = select(User).order_by(User.created_at.desc(), User.id)
    if q:
        query = query.where(or_(like(User.name, q), like(User.email, q)))
    if role:
        query = query.where(User.role == role)
    return listing(db, query, page, limit, user_view)


@router.patch("/users/{user_id}/active", response_model=None)
def user_active(user_id: str, data: Toggle, db: DB, admin: Admin):
    if user_id == admin.id:
        error(409, "Your own administrative access cannot be changed here.")
    user = fetch(db, User, user_id, lock=True)
    user.active = data.enabled
    if not data.enabled:
        db.execute(update(AuthSession).where(AuthSession.user_id == user.id).values(revoked=True))
    audit(db, admin, "user.access_changed", "user", user.id, str(data.enabled))
    db.commit()
    return user_view(user)


@router.patch("/users/{user_id}/role", response_model=None)
def user_role(user_id: str, data: RoleUpdate, db: DB, admin: Admin):
    if user_id == admin.id:
        error(409, "Your own administrative access cannot be changed here.")
    user = fetch(db, User, user_id, lock=True)
    if user.role == data.role:
        return user_view(user)
    if data.role == Role.STUDENT:
        if not db.scalar(select(Student.id).where(Student.user_id == user.id)):
            error(409, "This account has no linked student profile.")
        user.approval = Approval.PENDING
    elif data.role == Role.COMPANY:
        link = db.scalar(select(CompanyUser).where(CompanyUser.user_id == user.id))
        if not link or link.company.archived:
            error(409, "This account has no available company profile.")
        user.approval = link.company.approval
    else:
        user.approval = Approval.APPROVED
    user.role = data.role
    db.execute(update(AuthSession).where(AuthSession.user_id == user.id).values(revoked=True))
    audit(db, admin, "user.role_changed", "user", user.id, data.role)
    db.commit()
    return user_view(user)

