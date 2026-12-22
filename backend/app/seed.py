from argparse import ArgumentParser
from datetime import timedelta
from getpass import getpass
import os

from email_validator import EmailNotValidError, validate_email
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import engine, now
from .domain import Approval, InterviewState, JobState, Role, Stage
from .models import Application, ApplicationHistory, Company, CompanyUser, CompanyVisit, Interview, Job, JobCriteria, Notification, Placement, Student, StudentAcademic, StudentCertification, StudentProject, StudentSkill, User
from .routers.hiring import campus_date
from .security import passwords
from .services.events import audit

DEMO_DOMAIN = "placementdesk.example.com"
DEMO_PASSWORD = "PlacementDemo2026!"  # Accepted only by the development seed command.


def admin_account(email, name, password):
    if len(password) < 12:
        raise SystemExit("Use a password of at least 12 characters.")
    try:
        email = validate_email(email, check_deliverability=False).normalized.lower()
    except EmailNotValidError as error:
        raise SystemExit(str(error)) from error
    with Session(engine()) as db, db.begin():
        if db.scalar(select(User.id).where(User.email == email)):
            raise SystemExit("An account with that email already exists.")
        db.add(User(email=email, name=name.strip(), password_hash=passwords.hash(password), role=Role.ADMIN,
                    approval=Approval.APPROVED))


def seed():
    if settings().environment != "development":
        raise SystemExit("Demo records require ENVIRONMENT=development.")
    with Session(engine(), expire_on_commit=False) as db, db.begin():
        if db.scalar(select(User.id).where(User.email == f"admin@{DEMO_DOMAIN}")):
            print("Demo accounts are already present.")
            return
        if db.scalar(select(User.id).limit(1)):
            raise SystemExit("Seed demo data into an empty database.")
        password_hash = passwords.hash(os.environ.get("DEMO_PASSWORD", DEMO_PASSWORD))
        current = now()
        today = campus_date()
        names = ["Rohit Patil", "Sakshi Jadhav", "Rahul More", "Mrunali Desai", "Ananya Kulkarni",
                 "Aditya Joshi", "Nisha Pawar", "Karan Shah", "Neha Mehta", "Ishaan Rao"]
        departments = ["AI & Data Science", "Computer Engineering", "Information Technology"]
        admin = User(email=f"admin@{DEMO_DOMAIN}", name="Priya Sharma", password_hash=password_hash,
                     role=Role.ADMIN, approval=Approval.APPROVED)
        students = []
        for index, name in enumerate(names):
            user = User(email=f"student{index + 1}@{DEMO_DOMAIN}", name=name, password_hash=password_hash,
                        role=Role.STUDENT, approval=Approval.PENDING if index >= 8 else Approval.APPROVED)
            department = departments[index % len(departments)]
            academic = StudentAcademic(college="Deccan Institute of Technology", department=department,
                                       degree="BE", qualification=f"BE {department}", specialization=department,
                                       current_term="Semester 7", passout_year=current.year + 1,
                                       cgpa=round(8.8 - index * 0.17, 2), percentage=86 - index * 2, backlogs=0)
            skills = [StudentSkill(name=skill, kind="technical") for skill in
                      (("Python", "SQL", "Machine Learning") if index % 2 == 0 else ("React", "TypeScript", "SQL"))]
            students.append(Student(user=user, academic_verified=index < 8, student_code=f"DIT-{index + 1201}", academics=academic, skills=skills,
                                    phone=f"+91 55501 00{index:03}", city="Pune", state="Maharashtra",
                                    domain=department, experience_months=index % 6, projects=[
                                        StudentProject(name="Campus transport planner", description="Analyzed route usage and wait times.",
                                                       technologies="Python, SQL")
                                    ], certifications=[StudentCertification(name="Data Fundamentals", issuer="Campus Learning Cell")]))
        company_specs = [
            ("Asterbyte Labs", "Software engineering", "Pune"),
            ("Northstar Analytics", "Data & analytics", "Mumbai"),
            ("Vistara Cloudworks", "Cloud infrastructure", "Bengaluru"),
            ("Meridian Product Studio", "Product development", "Pune"),
            ("Ridgeway Digital", "Technology consulting", "Hyderabad"),
        ]
        companies = [Company(name=name, domain=domain, location=city, company_code=f"CO-{index + 1070}",
                             approval=Approval.APPROVED, description=f"Graduate recruitment for our {domain.lower()} team.")
                     for index, (name, domain, city) in enumerate(company_specs)]
        recruiter = User(email=f"company@{DEMO_DOMAIN}", name="Aarav Rao", password_hash=password_hash,
                         role=Role.COMPANY, approval=Approval.APPROVED)
        db.add_all([admin, recruiter, *students, *companies])
        db.flush()
        db.add(CompanyUser(company_id=companies[0].id, user_id=recruiter.id))
        job_specs = [
            (0, "Graduate Software Engineer", "Python, SQL", 8.5, JobState.PUBLISHED),
            (0, "Frontend Engineering Intern", "React", 5.0, JobState.PUBLISHED),
            (1, "Associate Data Analyst", "Python, SQL", 7.2, JobState.PUBLISHED),
            (2, "Cloud Operations Associate", "SQL", 9.0, JobState.PUBLISHED),
            (3, "Junior Product Developer", "React, TypeScript", 8.0, JobState.PUBLISHED),
            (4, "Graduate Technology Consultant", "", 6.8, JobState.PENDING),
            (0, "Platform Engineering Fellow", "Python", 7.0, JobState.PENDING),
            (1, "Business Intelligence Intern", "SQL", 4.0, JobState.APPROVED),
        ]
        jobs = []
        publication_ages = (25, 12, 60, 0, 20)
        for idx, (company_index, position, skills, ctc, status) in enumerate(job_specs):
            company = companies[company_index]
            created = current - timedelta(days=publication_ages[idx] if status == JobState.PUBLISHED else idx)
            jobs.append(Job(company=company, position=position, domain=company.domain, location=company.location,
                            description=f"Join the {company.name} graduate team to develop practical solutions, collaborate with mentors and deliver a project during your first term.",
                            ctc_lpa=ctc, employment_type="Internship" if "Intern" in position else "Full-time",
                            contract_type="Graduate programme", openings=idx + 2, status=status,
                            deadline=current + timedelta(days=14 + idx * 2), created_at=created,
                            published_at=created if status == JobState.PUBLISHED else None,
                            criteria=JobCriteria(qualifications="BE, BTech", required_skills=skills, preferred_skills="Git",
                                                 max_backlogs=0, minimum_cgpa=7, passout_year=current.year + 1)))
        morning = current.replace(hour=5, minute=0, second=0, microsecond=0)
        jobs[0].drive_at = morning + timedelta(days=16)
        jobs[0].venue = "Career Centre, Hall A"
        jobs[1].drive_at = morning + timedelta(days=2)
        jobs[2].drive_at = morning + timedelta(days=1, hours=2)
        jobs[2].venue = "Career Centre, Room 305"
        jobs[4].drive_at = morning + timedelta(days=3)
        jobs[4].venue = "Design Studio"
        jobs[1].venue = "Placement Cell, Room 204"
        db.add_all(jobs)
        db.flush()
        for index, (student_index, job_index, status) in enumerate([
            (0, 0, Stage.SHORTLISTED), (1, 1, Stage.INTERVIEW_SCHEDULED), (2, 0, Stage.SELECTED),
            (3, 4, Stage.REJECTED), (4, 3, Stage.APPLIED), (6, 2, Stage.SELECTED), (7, 1, Stage.UNDER_REVIEW),
            (0, 2, Stage.INTERVIEW_SCHEDULED), (5, 4, Stage.INTERVIEW_SCHEDULED),
        ]):
            job = jobs[job_index]
            submitted = min(current, job.published_at + timedelta(days=2, hours=index))
            application = Application(student=students[student_index], job=job, status=status, created_at=submitted)
            db.add(application)
            db.flush()
            db.add(ApplicationHistory(application_id=application.id, status=Stage.APPLIED,
                                      actor_id=application.student.user_id, created_at=application.created_at))
            if status != Stage.APPLIED:
                updated = current - timedelta(days=index * 9) if status == Stage.SELECTED else current
                db.add(ApplicationHistory(application_id=application.id, status=status, actor_id=admin.id, created_at=updated))
            if status == Stage.SELECTED:
                db.add(Placement(application_id=application.id, offered_ctc_lpa=application.job.ctc_lpa,
                                 selection_date=today - timedelta(days=index * 9),
                                 issued_at=updated + timedelta(days=1),
                                 decided_at=None if index == 2 else updated + timedelta(days=2),
                                 joining_date=None if index == 2 else today - timedelta(days=5),
                                 status="offered" if index == 2 else "joined"))
            if status == Stage.INTERVIEW_SCHEDULED:
                db.add(Interview(application=application, round_name={1: "Technical interview", 2: "Case discussion", 4: "Portfolio review"}[job_index],
                                 scheduled_at=job.drive_at, location=job.venue, interview_type="On-site", status=InterviewState.SCHEDULED))
            db.add(Notification(user_id=application.student.user_id, title="Application update",
                                body=f"Check your application for {application.job.position}.", href=f"/applications/{application.id}"))
        db.add(CompanyVisit(company=companies[0], visit_date=today - timedelta(days=7), location="Career Centre",
                            representative="Aarav Rao", purpose="Graduate recruitment discussion",
                            summary="Reviewed internship and full-time opportunities.", next_follow_up=today + timedelta(days=14),
                            company_upload_allowed=True))
        audit(db, admin, "demo.seeded", "user", admin.id, "Created demonstration placement records.")
    print("Seeded 10 students, 5 companies, 8 jobs, and sample recruitment activity.")


if __name__ == "__main__":
    parser = ArgumentParser(description="Provision placement portal accounts and development data.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("demo")
    admin_parser = commands.add_parser("admin")
    admin_parser.add_argument("--email", required=True)
    admin_parser.add_argument("--name", required=True)
    args = parser.parse_args()
    if args.command == "demo":
        seed()
    else:
        admin_account(args.email, args.name, getpass("Administrator password: "))

