from datetime import date, datetime
from uuid import uuid4

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, now
from .domain import Approval, InterviewState, JobState, Stage


def uid():
    return uuid4().hex


class Record:
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


class User(Record, Base):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(16), index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    approval: Mapped[str] = mapped_column(String(16), default=Approval.PENDING, index=True)


class AuthSession(Record, Base):
    __tablename__ = "auth_sessions"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class CredentialToken(Record, Base):
    __tablename__ = "credential_tokens"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    kind: Mapped[str] = mapped_column(String(20))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consumed: Mapped[bool] = mapped_column(Boolean, default=False)


class Student(Record, Base):
    __tablename__ = "students"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), unique=True)
    student_code: Mapped[str] = mapped_column(String(40), unique=True)
    phone: Mapped[str] = mapped_column(String(40), default="")
    address: Mapped[str] = mapped_column(String(300), default="")
    city: Mapped[str] = mapped_column(String(100), default="")
    state: Mapped[str] = mapped_column(String(100), default="")
    linkedin: Mapped[str] = mapped_column(String(500), default="")
    github: Mapped[str] = mapped_column(String(500), default="")
    portfolio: Mapped[str] = mapped_column(String(500), default="")
    domain: Mapped[str] = mapped_column(String(120), default="")
    experience: Mapped[str] = mapped_column(Text, default="")
    internships: Mapped[str] = mapped_column(Text, default="")
    experience_months: Mapped[int | None]
    hobbies: Mapped[str] = mapped_column(Text, default="")
    opted_out: Mapped[bool] = mapped_column(Boolean, default=False)
    academic_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    correction: Mapped[str] = mapped_column(Text, default="")
    placement_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    user: Mapped[User] = relationship(lazy="joined")
    academics: Mapped["StudentAcademic | None"] = relationship(lazy="selectin", cascade="all, delete-orphan")
    skills: Mapped[list["StudentSkill"]] = relationship(lazy="selectin", cascade="all, delete-orphan")
    projects: Mapped[list["StudentProject"]] = relationship(lazy="selectin", cascade="all, delete-orphan")
    certifications: Mapped[list["StudentCertification"]] = relationship(lazy="selectin", cascade="all, delete-orphan")


class StudentAcademic(Record, Base):
    __tablename__ = "student_academics"

    student_id: Mapped[str] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), unique=True)
    college: Mapped[str] = mapped_column(String(180), default="")
    department: Mapped[str] = mapped_column(String(120), default="")
    degree: Mapped[str] = mapped_column(String(100), default="")
    qualification: Mapped[str] = mapped_column(String(120), default="")
    specialization: Mapped[str] = mapped_column(String(120), default="")
    current_term: Mapped[str] = mapped_column(String(60), default="")
    passout_year: Mapped[int | None]
    cgpa: Mapped[float | None]
    percentage: Mapped[float | None]
    backlogs: Mapped[int | None]
    history: Mapped[str] = mapped_column(Text, default="")


class StudentSkill(Record, Base):
    __tablename__ = "student_skills"
    __table_args__ = (UniqueConstraint("student_id", "kind", "name"),)

    student_id: Mapped[str] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(100))


class StudentProject(Record, Base):
    __tablename__ = "student_projects"

    student_id: Mapped[str] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, default="")
    domain: Mapped[str] = mapped_column(String(100), default="")
    technologies: Mapped[str] = mapped_column(String(500), default="")
    link: Mapped[str] = mapped_column(String(500), default="")
    github: Mapped[str] = mapped_column(String(500), default="")


class StudentCertification(Record, Base):
    __tablename__ = "student_certifications"

    student_id: Mapped[str] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    issuer: Mapped[str] = mapped_column(String(120), default="")
    link: Mapped[str] = mapped_column(String(500), default="")


class Company(Record, Base):
    __tablename__ = "companies"

    company_code: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    domain: Mapped[str] = mapped_column(String(120), default="")
    location: Mapped[str] = mapped_column(String(150), default="")
    head_office: Mapped[str] = mapped_column(String(200), default="")
    branches: Mapped[str] = mapped_column(Text, default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    email: Mapped[str] = mapped_column(String(254), default="")
    linkedin: Mapped[str] = mapped_column(String(500), default="")
    website: Mapped[str] = mapped_column(String(500), default="")
    hr_name: Mapped[str] = mapped_column(String(120), default="")
    hr_email: Mapped[str] = mapped_column(String(254), default="")
    hr_phone: Mapped[str] = mapped_column(String(40), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    approval: Mapped[str] = mapped_column(String(16), default=Approval.PENDING, index=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)


class CompanyUser(Record, Base):
    __tablename__ = "company_users"

    company_id: Mapped[str] = mapped_column(ForeignKey("companies.id"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), unique=True)
    company: Mapped[Company] = relationship(lazy="joined")


class Job(Record, Base):
    __tablename__ = "jobs"
    drive_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    venue: Mapped[str | None] = mapped_column(String(500))

    company_id: Mapped[str] = mapped_column(ForeignKey("companies.id"), index=True)
    position: Mapped[str] = mapped_column(String(160), index=True)
    domain: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(Text)
    location: Mapped[str] = mapped_column(String(160), default="")
    ctc_lpa: Mapped[float | None]
    employment_type: Mapped[str] = mapped_column(String(40))
    contract_type: Mapped[str] = mapped_column(String(60), default="")
    openings: Mapped[int] = mapped_column(Integer, default=1)
    deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16), default=JobState.PENDING, index=True)
    review_note: Mapped[str] = mapped_column(Text, default="")
    company: Mapped[Company] = relationship(lazy="joined")
    criteria: Mapped["JobCriteria"] = relationship(lazy="selectin", cascade="all, delete-orphan")


class JobCriteria(Record, Base):
    __tablename__ = "job_eligibility_criteria"

    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), unique=True)
    qualifications: Mapped[str] = mapped_column(Text, default="")
    specializations: Mapped[str] = mapped_column(Text, default="")
    passout_year: Mapped[int | None]
    minimum_cgpa: Mapped[float | None]
    minimum_percentage: Mapped[float | None]
    max_backlogs: Mapped[int | None]
    required_skills: Mapped[str] = mapped_column(Text, default="")
    preferred_skills: Mapped[str] = mapped_column(Text, default="")
    minimum_experience_months: Mapped[int | None]
    eligible_cities: Mapped[str] = mapped_column(Text, default="")
    required_certifications: Mapped[str] = mapped_column(Text, default="")


class Application(Record, Base):
    __tablename__ = "applications"
    attendance: Mapped[str | None] = mapped_column(String(20))
    __table_args__ = (UniqueConstraint("student_id", "job_id"),)

    student_id: Mapped[str] = mapped_column(ForeignKey("students.id"), index=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id"), index=True)
    status: Mapped[str] = mapped_column(String(24), default=Stage.APPLIED, index=True)
    student: Mapped[Student] = relationship()
    job: Mapped[Job] = relationship(lazy="joined")


class JobOptOut(Record, Base):
    __tablename__ = "job_opt_outs"
    __table_args__ = (UniqueConstraint("student_id", "job_id"),)

    student_id: Mapped[str] = mapped_column(ForeignKey("students.id"), index=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("jobs.id"), index=True)


class ApplicationHistory(Record, Base):
    __tablename__ = "application_status_history"

    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(24))
    comment: Mapped[str] = mapped_column(Text, default="")


class ApplicantNote(Record, Base):
    __tablename__ = "applicant_notes"

    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    author_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    body: Mapped[str] = mapped_column(Text)


class Interview(Record, Base):
    __tablename__ = "interviews"

    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    round_name: Mapped[str] = mapped_column(String(100))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    location: Mapped[str] = mapped_column(String(500))
    interview_type: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(20), default=InterviewState.SCHEDULED, index=True)
    feedback: Mapped[str] = mapped_column(Text, default="")
    hr_comments: Mapped[str] = mapped_column(Text, default="")
    result: Mapped[str] = mapped_column(Text, default="")
    application: Mapped[Application] = relationship(lazy="joined")


class Placement(Record, Base):
    __tablename__ = "placements"
    issued_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), unique=True)
    offered_ctc_lpa: Mapped[float | None]
    selection_date: Mapped[date] = mapped_column(Date, index=True)
    joining_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(24), default="offered")
    remarks: Mapped[str] = mapped_column(Text, default="")
    application: Mapped[Application] = relationship(lazy="joined")


class CompanyVisit(Record, Base):
    __tablename__ = "company_visits"

    company_id: Mapped[str] = mapped_column(ForeignKey("companies.id"), index=True)
    visit_date: Mapped[date] = mapped_column(Date, index=True)
    location: Mapped[str] = mapped_column(String(160))
    representative: Mapped[str] = mapped_column(String(120), default="")
    contact: Mapped[str] = mapped_column(String(160), default="")
    purpose: Mapped[str] = mapped_column(String(250))
    summary: Mapped[str] = mapped_column(Text, default="")
    requirements_discussed: Mapped[str] = mapped_column(Text, default="")
    next_follow_up: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str] = mapped_column(Text, default="")
    company_upload_allowed: Mapped[bool] = mapped_column(Boolean, default=False)
    company: Mapped[Company] = relationship(lazy="joined")


class UploadedFile(Record, Base):
    __tablename__ = "uploaded_files"
    __table_args__ = (UniqueConstraint("student_id", "kind"), UniqueConstraint("company_id", "kind"))

    uploader_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    student_id: Mapped[str | None] = mapped_column(ForeignKey("students.id"), index=True)
    company_id: Mapped[str | None] = mapped_column(ForeignKey("companies.id"), index=True)
    visit_id: Mapped[str | None] = mapped_column(ForeignKey("company_visits.id"), index=True)
    kind: Mapped[str] = mapped_column(String(24))
    filename: Mapped[str] = mapped_column(String(180))
    mime_type: Mapped[str] = mapped_column(String(50))
    size: Mapped[int]
    storage_key: Mapped[str] = mapped_column(String(32), unique=True)


class Notification(Record, Base):
    __tablename__ = "notifications"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(Text)
    href: Mapped[str] = mapped_column(String(250), default="")
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class EmailEvent(Record, Base):
    __tablename__ = "email_events"

    recipient: Mapped[str] = mapped_column(String(254))
    subject: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    attempted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sensitive: Mapped[bool] = mapped_column(Boolean, default=False)


class AuditLog(Record, Base):
    __tablename__ = "audit_logs"

    actor_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), index=True)
    action: Mapped[str] = mapped_column(String(80), index=True)
    entity: Mapped[str] = mapped_column(String(50))
    entity_id: Mapped[str] = mapped_column(String(32))
    detail: Mapped[str] = mapped_column(Text, default="")
    actor: Mapped[User | None] = relationship(lazy="joined")

