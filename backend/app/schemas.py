from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, EmailStr, Field, HttpUrl, StringConstraints, TypeAdapter

from .domain import Approval, InterviewState, JobState, Role, Stage

Short = Annotated[str, StringConstraints(max_length=120)]
Name = Annotated[str, StringConstraints(min_length=2, max_length=120)]
Text = Annotated[str, StringConstraints(max_length=5000)]
Code = Annotated[str, StringConstraints(min_length=1, max_length=40)]
Year = Annotated[int, Field(ge=1990, le=2100)]
CGPA = Annotated[float, Field(ge=0, le=10)]
Percentage = Annotated[float, Field(ge=0, le=100)]
Number = Annotated[int, Field(ge=0, le=1000)]
Compensation = Annotated[float, Field(ge=0, le=1000)]
Password = Annotated[str, StringConstraints(min_length=12, max_length=128)]


def web_url(value: str):
    if value:
        TypeAdapter(HttpUrl).validate_python(value)
    return value


Link = Annotated[str, StringConstraints(max_length=500), AfterValidator(web_url)]


class Input(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid", allow_inf_nan=False)


class Login(Input):
    model_config = ConfigDict(str_strip_whitespace=False, extra="forbid")
    email: EmailStr
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class Registration(Login):
    name: Name
    password: Password


class StudentRegistration(Registration):
    student_code: Code


class CompanyRegistration(Registration):
    company_name: Annotated[str, StringConstraints(min_length=2, max_length=160)]


class Invite(Input):
    email: EmailStr
    name: Name
    student_code: Code


class Forgot(Input):
    email: EmailStr


class Reset(Input):
    model_config = ConfigDict(str_strip_whitespace=False, extra="forbid")
    token: Annotated[str, StringConstraints(min_length=20, max_length=128)]
    password: Password


class UserView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    name: str
    role: Role
    active: bool
    approval: Approval
    created_at: datetime


class LoginView(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserView


class Academic(Input):
    college: Annotated[str, StringConstraints(max_length=180)] = ""
    department: Short = ""
    degree: Annotated[str, StringConstraints(max_length=100)] = ""
    qualification: Short = ""
    specialization: Short = ""
    current_term: Annotated[str, StringConstraints(max_length=60)] = ""
    passout_year: Year | None = None
    cgpa: CGPA | None = None
    percentage: Percentage | None = None
    backlogs: Number | None = None
    history: Text = ""


class Skill(Input):
    name: Annotated[str, StringConstraints(min_length=1, max_length=100)]
    kind: Literal["technical", "language", "tool"] = "technical"


class Project(Input):
    name: Annotated[str, StringConstraints(min_length=1, max_length=160)]
    description: Text = ""
    domain: Annotated[str, StringConstraints(max_length=100)] = ""
    technologies: Annotated[str, StringConstraints(max_length=500)] = ""
    link: Link = ""
    github: Link = ""


class Certification(Input):
    name: Annotated[str, StringConstraints(min_length=1, max_length=160)]
    issuer: Short = ""
    link: Link = ""


class Profile(Input):
    name: Name
    phone: Annotated[str, StringConstraints(max_length=40)] = ""
    address: Annotated[str, StringConstraints(max_length=300)] = ""
    city: Annotated[str, StringConstraints(max_length=100)] = ""
    state: Annotated[str, StringConstraints(max_length=100)] = ""
    linkedin: Link = ""
    github: Link = ""
    portfolio: Link = ""
    domain: Short = ""
    experience: Text = ""
    internships: Text = ""
    experience_months: Number | None = None
    hobbies: Text = ""
    academics: Academic = Field(default_factory=Academic)
    skills: list[Skill] = Field(default_factory=list, max_length=100)
    projects: list[Project] = Field(default_factory=list, max_length=30)
    certifications: list[Certification] = Field(default_factory=list, max_length=30)


class Toggle(Input):
    enabled: bool


class ApprovalUpdate(Input):
    approval: Literal[Approval.APPROVED, Approval.REJECTED]
    note: Text = ""


class RoleUpdate(Input):
    role: Role


class CompanyInput(Input):
    name: Annotated[str, StringConstraints(min_length=2, max_length=160)]
    domain: Short = ""
    location: Annotated[str, StringConstraints(max_length=150)] = ""
    head_office: Annotated[str, StringConstraints(max_length=200)] = ""
    branches: Text = ""
    phone: Annotated[str, StringConstraints(max_length=40)] = ""
    email: EmailStr | Literal[""] = ""
    linkedin: Link = ""
    website: Link = ""
    hr_name: Short = ""
    hr_email: EmailStr | Literal[""] = ""
    hr_phone: Annotated[str, StringConstraints(max_length=40)] = ""
    description: Text = ""


class Criteria(Input):
    qualifications: Text = ""
    specializations: Text = ""
    passout_year: Year | None = None
    minimum_cgpa: CGPA | None = None
    minimum_percentage: Percentage | None = None
    max_backlogs: Number | None = None
    required_skills: Text = ""
    preferred_skills: Text = ""
    minimum_experience_months: Number | None = None
    eligible_cities: Text = ""
    required_certifications: Text = ""


class JobInput(Input):
    company_id: str | None = None
    position: Annotated[str, StringConstraints(min_length=2, max_length=160)]
    domain: Short = ""
    description: Annotated[str, StringConstraints(min_length=5, max_length=5000)]
    location: Annotated[str, StringConstraints(max_length=160)] = ""
    ctc_lpa: Compensation | None = None
    employment_type: Literal["Full-time", "Part-time", "Internship", "Contract"]
    contract_type: Annotated[str, StringConstraints(max_length=60)] = ""
    openings: Annotated[int, Field(ge=1, le=10000)] = 1
    deadline: AwareDatetime
    criteria: Criteria = Field(default_factory=Criteria)


class Review(Input):
    status: JobState
    note: Text = ""


class StatusUpdate(Input):
    status: Stage
    comment: Text = ""


class Note(Input):
    body: Annotated[str, StringConstraints(min_length=1, max_length=5000)]


class InterviewInput(Input):
    round_name: Annotated[str, StringConstraints(min_length=1, max_length=100)]
    scheduled_at: AwareDatetime
    location: Annotated[str, StringConstraints(min_length=1, max_length=500)]
    interview_type: Literal["On-site", "Online", "Phone"]
    status: InterviewState = InterviewState.SCHEDULED
    feedback: Text = ""
    hr_comments: Text = ""
    result: Text = ""


class PlacementInput(Input):
    offered_ctc_lpa: Compensation | None = None
    joining_date: date | None = None
    status: Literal["offered", "accepted", "joined", "declined"] = "offered"
    remarks: Text = ""


class VisitInput(Input):
    company_id: str
    visit_date: date
    location: Annotated[str, StringConstraints(min_length=1, max_length=160)]
    representative: Short = ""
    contact: Annotated[str, StringConstraints(max_length=160)] = ""
    purpose: Annotated[str, StringConstraints(min_length=1, max_length=250)]
    summary: Text = ""
    requirements_discussed: Text = ""
    next_follow_up: date | None = None
    notes: Text = ""
    company_upload_allowed: bool = False


class Broadcast(Input):
    title: Annotated[str, StringConstraints(min_length=2, max_length=160)]
    body: Annotated[str, StringConstraints(min_length=2, max_length=5000)]
    role: Role | None = None
    user_id: str | None = None
    email: bool = False


class MediaView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    filename: str
    mime_type: str
    size: int
    kind: str


class EligibilityView(BaseModel):
    status: Literal["eligible", "not_eligible", "pending_information"]
    reasons: list[str]
    preferred_matches: list[str]

