from fastapi import APIRouter
from sqlalchemy import select

from .directory import Limit, Page, Search, like
from ..domain import Role
from ..models import Company, CompanyVisit
from ..schemas import VisitInput
from ..security import Admin, DB, Recruiter, company_for, error, fetch
from ..services.events import audit
from ..views import listing, visit_view

router = APIRouter(prefix="/visits", tags=["Company visits"])


def scoped_visit(db, visit_id, actor, lock=False):
    visit = fetch(db, CompanyVisit, visit_id, lock=lock)
    if actor.role == Role.COMPANY and company_for(db, actor, approved=True).id != visit.company_id:
        error(404, "Visit not found.")
    return visit


@router.get("")
def visits(db: DB, actor: Recruiter, company_id: str | None = None, q: Search = "", page: Page = 1, limit: Limit = 20):
    query = select(CompanyVisit).join(Company).order_by(CompanyVisit.visit_date.desc(), CompanyVisit.id)
    if actor.role == Role.COMPANY:
        query = query.where(CompanyVisit.company_id == company_for(db, actor, approved=True).id)
    if company_id:
        query = query.where(CompanyVisit.company_id == company_id)
    if q:
        query = query.where(like(Company.name, q) | like(CompanyVisit.purpose, q) | like(CompanyVisit.location, q))
    return listing(db, query, page, limit, lambda row: visit_view(db, row))


def validate_visit(db, data):
    company = fetch(db, Company, data.company_id)
    if company.archived:
        error(409, "Select an active company.")
    if data.next_follow_up and data.next_follow_up < data.visit_date:
        error(422, "Follow-up date must be on or after the visit.")


@router.post("", status_code=201)
def create_visit(data: VisitInput, db: DB, admin: Admin):
    validate_visit(db, data)
    visit = CompanyVisit(**data.model_dump())
    db.add(visit)
    db.flush()
    audit(db, admin, "visit.created", "visit", visit.id)
    db.commit()
    return visit_view(db, visit)


@router.get("/{visit_id}")
def visit(visit_id: str, db: DB, actor: Recruiter):
    return visit_view(db, scoped_visit(db, visit_id, actor))


@router.put("/{visit_id}")
def edit_visit(visit_id: str, data: VisitInput, db: DB, admin: Admin):
    validate_visit(db, data)
    row = scoped_visit(db, visit_id, admin, lock=True)
    if row.company_id != data.company_id:
        error(409, "A visit is tied to its original company.")
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    audit(db, admin, "visit.updated", "visit", row.id)
    db.commit()
    return visit_view(db, row)

