from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import BytesIO
from urllib.parse import parse_qs, urlsplit

import pytest
from openpyxl import load_workbook
from PIL import Image
from pypdf import PdfReader, PdfWriter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import now
from app.models import EmailEvent, Interview, Job, Placement
from app.services import events
from conftest import PASSWORD

ADMIN = "officer@college.example.com"
STUDENT = "candidate@college.example.com"
COMPANY = "recruiter@partners.example.com"
OTHER = "other@partners.example.com"


def request(client, method, path, expected=200, **options):
    response = client.request(method, f"/api{path}", **options)
    assert response.status_code == expected, response.text
    return response


def login(client, email, password=PASSWORD):
    data = request(client, "POST", "/auth/login", json={"email": email, "password": password}).json()
    return {"Authorization": "Bearer " + data["access_token"]}


def student_account(client, admin, email=STUDENT, code="DIT-001", approved=True):
    request(client, "POST", "/auth/register/student", 201, json={
        "name": "Campus Candidate", "email": email, "password": PASSWORD, "student_code": code,
    })
    headers = login(client, email)
    profile = request(client, "GET", "/students/me", headers=headers).json()
    if approved:
        request(client, "PATCH", f"/students/{profile['id']}/approval", headers=admin, json={"approval": "approved"})
    return headers, profile["id"]


def fill_profile(client, admin, student, *, skills=("Python", "SQL"), cgpa=8.2, backlogs=0, verify=True):
    profile = request(client, "PUT", "/students/me", headers=student, json={
        "name": "Campus Candidate", "phone": "555-0100", "city": "Pune", "experience_months": 0,
        "academics": {"college": "Institute of Technology", "degree": "BE", "qualification": "BE AI & DS",
                      "department": "AI & Data Science", "passout_year": 2027, "cgpa": cgpa, "backlogs": backlogs},
        "skills": [{"name": name} for name in skills],
        "projects": [{"name": "Library planner", "link": "https://example.com/project"}],
        "certifications": [{"name": "Data Fundamentals"}],
    }).json()

    if verify:
        request(client, "POST", f"/academics/{profile['id']}/verify", headers=admin, json=profile["academics"])
    return profile


def company_account(client, admin, email=COMPANY, name="Campus Systems"):
    request(client, "POST", "/auth/register/company", 201, json={
        "name": "Campus Recruiter", "company_name": name, "email": email, "password": PASSWORD,
    })
    headers = login(client, email)
    company = request(client, "GET", "/companies/me", headers=headers).json()
    request(client, "POST", "/jobs", 403, headers=headers, json=job_body())
    request(client, "PATCH", f"/companies/{company['id']}/approval", headers=admin, json={"approval": "approved"})
    return headers, company["id"]


def job_body(**overrides):
    return {
        "position": "Data Engineering Trainee", "description": "Work on graduate data projects.",
        "employment_type": "Full-time", "ctc_lpa": 8.5, "location": "Pune", "openings": 2,
        "deadline": (now() + timedelta(days=3)).isoformat(),
        "criteria": {"qualifications": "BE / BTech", "minimum_cgpa": 7.5, "passout_year": 2027, "max_backlogs": 0,
                     "required_skills": "Python, SQL", "preferred_skills": "Git", "eligible_cities": "Pune, Mumbai"},
        **overrides,
    }


def publish(client, admin, company, **overrides):
    data = request(client, "POST", "/jobs", 201, headers=company, json=job_body(**overrides)).json()
    path = f"/jobs/{data['id']}/review"
    request(client, "PATCH", path, 403, headers=company, json={"status": "published"})
    request(client, "PATCH", path, 409, headers=admin, json={"status": "published"})
    request(client, "PATCH", path, headers=admin, json={"status": "approved"})
    request(client, "PATCH", path, headers=admin, json={"status": "published"})
    return data["id"]


def upload_resume(client, actor):
    writer = PdfWriter()
    writer.add_blank_page(210, 297)
    output = BytesIO()
    writer.write(output)
    return request(client, "PUT", "/files/student/resume", headers=actor, files={
        "file": ("resume.pdf", output.getvalue(), "application/pdf"),
    }).json()["id"]


def test_auth_registration_invitation_password_reset_and_logout(client, app_db):
    admin = login(client, ADMIN)
    request(client, "GET", "/dashboard", 401)
    request(client, "POST", "/auth/login", 401, json={"email": ADMIN, "password": "incorrect"})
    student, identifier = student_account(client, admin, approved=False)
    assert request(client, "GET", "/students/me", headers=student).json()["user"]["approval"] == "pending"
    request(client, "GET", "/students", 403, headers=student)
    request(client, "GET", f"/students/{identifier}", 403, headers=student)
    request(client, "PATCH", f"/students/{identifier}/approval", headers=admin, json={"approval": "approved"})
    assert request(client, "GET", "/notifications", headers=student).json()["unread"] == 1
    invite = request(client, "POST", "/auth/invite/student", 201, headers=admin, json={
        "name": "Invited Student", "email": "invited@college.example.com", "student_code": "DIT-INV",
    }).json()
    secret = parse_qs(urlsplit(invite["invitation_url"]).fragment)["token"][0]
    new_password = "Invited-Password123"
    request(client, "POST", "/auth/reset", 204, json={"token": secret, "password": new_password})
    request(client, "POST", "/auth/reset", 400, json={"token": secret, "password": new_password})
    invite_auth = login(client, "invited@college.example.com", new_password)
    request(client, "POST", "/auth/logout", 204, headers=invite_auth)
    request(client, "GET", "/auth/me", 401, headers=invite_auth)
    request(client, "POST", "/auth/forgot", 202, json={"email": STUDENT})
    with Session(app_db) as db:
        event = db.scalar(select(EmailEvent).where(EmailEvent.recipient == STUDENT, EmailEvent.sensitive))
        secret = parse_qs(urlsplit(event.body.split()[-1]).fragment)["token"][0]
    request(client, "POST", "/auth/reset", 204, json={"token": secret, "password": new_password})
    request(client, "GET", "/auth/me", 401, headers=student)
    login(client, STUDENT, new_password)


def test_eligibility_opt_out_and_deadline(client, app_db):
    admin = login(client, ADMIN)
    student, student_id = student_account(client, admin)
    company, _ = company_account(client, admin)
    job_id = publish(client, admin, company)
    path = f"/jobs/{job_id}"
    result = request(client, "GET", path, headers=student).json()
    assert result["eligibility"]["status"] == "pending_information"
    request(client, "POST", path + "/apply", 422, headers=student)
    fill_profile(client, admin, student, skills=("Python",), cgpa=7.0, verify=False)
    result = request(client, "GET", path, headers=student).json()["eligibility"]
    assert result["status"] == "not_eligible" and len(result["reasons"]) == 3
    profile = fill_profile(client, admin, student)
    assert profile["required_missing"] == [] and profile["projects"][0]["name"] == "Library planner"
    request(client, "GET", path + "/eligible-students?eligibility=eligible", 403, headers=company)
    matches = request(client, "GET", path + "/eligible-students?eligibility=eligible", headers=admin).json()
    assert matches["total"] == 1 and matches["items"][0]["id"] == student_id
    request(client, "PATCH", "/students/me/opt-out", headers=student, json={"enabled": True})
    request(client, "POST", path + "/apply", 422, headers=student)
    request(client, "PATCH", "/students/me/opt-out", headers=student, json={"enabled": False})
    request(client, "PATCH", path + "/opt-out", headers=student, json={"enabled": True})
    request(client, "POST", path + "/apply", 409, headers=student)
    request(client, "PATCH", path + "/opt-out", headers=student, json={"enabled": False})
    request(client, "POST", path + "/apply", 201, headers=student)
    request(client, "POST", path + "/apply", 409, headers=student)
    expired = publish(client, admin, company, position="Expired test opening")
    with Session(app_db) as db, db.begin():
        db.get(Job, expired).deadline = now() - timedelta(minutes=1)
    request(client, "POST", f"/jobs/{expired}/apply", 409, headers=student)


def test_hiring_files_reports_and_role_isolation(client, app_db):
    admin = login(client, ADMIN)
    student, _ = student_account(client, admin)
    fill_profile(client, admin, student, skills=("Python", "SQL", "Git"))
    company, company_id = company_account(client, admin)
    other_company, _ = company_account(client, admin, OTHER, "Independent Employer")
    resume_id = upload_resume(client, student)
    assert upload_resume(client, student) == resume_id
    file_path = f"/files/{resume_id}"
    request(client, "PUT", "/files/student/resume", 422, headers=student, files={
        "file": ("resume.pdf", b"invalid content", "application/pdf"),
    })
    request(client, "GET", file_path, 404, headers=company)
    request(client, "GET", file_path, headers=admin)
    request(client, "GET", file_path, headers=student)
    job_id = publish(client, admin, company)
    assert request(client, "GET", f"/jobs/{job_id}", headers=student).json()["eligibility"]["preferred_matches"] == ["Git"]
    notices = request(client, "GET", "/notifications", headers=student).json()["items"]
    assert any(notice["title"] == "New eligible opening" and notice["href"] == f"/jobs/{job_id}" for notice in notices)
    request(client, "GET", f"/jobs/{job_id}", 404, headers=other_company)
    row = request(client, "POST", f"/jobs/{job_id}/apply", 201, headers=student).json()
    path = f"/applications/{row['id']}"
    request(client, "GET", path, 404, headers=other_company)
    request(client, "GET", file_path, headers=company)
    request(client, "GET", file_path, 404, headers=other_company)
    request(client, "PATCH", path + "/status", 403, headers=student, json={"status": "shortlisted"})
    request(client, "PATCH", path + "/status", headers=company, json={"status": "shortlisted", "comment": "Meets criteria"})
    request(client, "POST", path + "/notes", 201, headers=company, json={"body": "Internal recruiter review"})
    interview = {"round_name": "Technical interview", "scheduled_at": (now() + timedelta(days=1)).isoformat(),
                 "location": "Careers Office", "interview_type": "On-site", "hr_comments": "Private notes"}
    round_one = request(client, "POST", path + "/interviews", 201, headers=company, json=interview).json()
    request(client, "POST", path + "/interviews", 201, headers=admin, json={
        **interview, "round_name": "HR interview", "scheduled_at": (now() + timedelta(days=2)).isoformat(),
    })
    request(client, "PUT", f"/interviews/{round_one['id']}", headers=company, json={**interview, "status": "completed"})
    personal = request(client, "GET", "/interviews", headers=student).json()["items"]
    assert len(personal) == 2 and all("hr_comments" not in item for item in personal)
    assert "notes" not in request(client, "GET", path, headers=student).json()
    request(client, "PATCH", path + "/status", 403, headers=company, json={"status": "selected"})
    request(client, "PATCH", path + "/status", headers=admin, json={"status": "selected"})
    request(client, "PATCH", path + "/status", headers=admin, json={"status": "selected"})
    with Session(app_db) as db:
        assert len(db.scalars(select(Placement)).all()) == 1
    history = request(client, "GET", path, headers=student).json()["history"]
    assert [item["status"] for item in reversed(history)] == ["applied", "shortlisted", "interview_scheduled", "selected"]
    request(client, "GET", "/reports/placements", 403, headers=company)
    csv = request(client, "GET", "/reports/placements?format=csv", headers=admin)
    assert "Data Engineering Trainee" in csv.text
    future = (now() + timedelta(days=2)).date().isoformat()
    assert request(client, "GET", f"/placements?date_from={future}", headers=admin).json()["total"] == 0
    filtered = request(client, "GET", f"/reports/placements?format=csv&date_from={future}", headers=admin)
    assert "Data Engineering Trainee" not in filtered.text
    sheet = load_workbook(BytesIO(request(client, "GET", "/reports/placements?format=xlsx", headers=admin).content),
                          read_only=True)
    assert len(list(sheet.active.values)) == 2
    pdf = request(client, "GET", "/reports/placements?format=pdf", headers=admin)
    assert "Data Engineering Trainee" in PdfReader(BytesIO(pdf.content)).pages[0].extract_text().replace("\n", " ")
    metrics = request(client, "GET", "/dashboard", headers=admin).json()["metrics"]
    assert (metrics["students"], metrics["companies"], metrics["placed_students"], metrics["applications"]) == (1, 2, 1, 1)
    assert request(client, "GET", "/dashboard", headers=company).json()["metrics"]["selected"] == 1
    for query in ("Campus Systems", "Campus Candidate", "DIT-001"):
        found = request(client, "GET", "/placements", headers=admin, params={"q": query}).json()
        assert len(found["items"]) == 1
    history = request(client, "GET", "/dashboard", headers=company).json()["placements"]
    assert [record["application_id"] for record in history] == [row["id"]]
    assert request(client, "GET", "/dashboard", headers=other_company).json()["placements"] == []
    assert request(client, "GET", "/dashboard", headers=other_company).json()["metrics"]["applications"] == 0
    assert request(client, "GET", "/dashboard", headers=student).json()["metrics"]["selected"] == 1
    assert request(client, "GET", "/notifications", headers=student).json()["unread"] >= 5
    request(client, "POST", "/notifications/read-all", 204, headers=student)
    assert request(client, "GET", "/notifications", headers=student).json()["unread"] == 0
    visit = request(client, "POST", "/visits", 201, headers=admin, json={
        "company_id": company_id, "visit_date": now().date().isoformat(), "location": "College", "purpose": "Hiring visit",
    }).json()
    visit_path = f"/visits/{visit['id']}"
    photo_data = BytesIO()
    Image.new("RGB", (60, 60), "teal").save(photo_data, format="PNG")
    photo = {"file": ("photo.png", photo_data.getvalue(), "image/png")}
    request(client, "POST", f"/files/visit/{visit['id']}", 403, headers=company, files=photo)
    request(client, "PUT", visit_path, headers=admin, json={
        "company_id": company_id, "visit_date": visit["visit_date"], "location": "College", "purpose": "Hiring visit",
        "company_upload_allowed": True,
    })
    media = request(client, "POST", f"/files/visit/{visit['id']}", 201, headers=company, files=photo).json()
    request(client, "GET", visit_path, 404, headers=other_company)
    request(client, "GET", f"/files/{media['id']}", headers=company)
    request(client, "GET", f"/files/{media['id']}", 404, headers=other_company)
    request(client, "DELETE", f"/files/{media['id']}", 204, headers=admin)


def test_rejection_and_withdrawal(client):
    admin = login(client, ADMIN)
    student, _ = student_account(client, admin)
    fill_profile(client, admin, student)
    company, company_id = company_account(client, admin)
    first = publish(client, admin, company)
    app = request(client, "POST", f"/jobs/{first}/apply", 201, headers=student).json()["id"]
    request(client, "POST", f"/applications/{app}/withdraw", headers=student)
    assert not request(client, "GET", "/students/me", headers=student).json()["opted_out"]
    second = publish(client, admin, company, position="Backend trainee")
    app = request(client, "POST", f"/jobs/{second}/apply", 201, headers=student).json()["id"]
    request(client, "PATCH", f"/applications/{app}/status", headers=company, json={"status": "rejected"})
    assert request(client, "GET", "/placements", headers=student).json()["total"] == 0
    request(client, "DELETE", f"/companies/{company_id}", 204, headers=admin)
    request(client, "GET", f"/jobs/{second}", 404, headers=student)
    request(client, "GET", "/companies/me", 403, headers=company)


def test_development_email_is_logged(client, app_db, monkeypatch):
    monkeypatch.setattr(events, "engine", lambda: app_db)
    admin = login(client, ADMIN)
    student, _ = student_account(client, admin)
    result = request(client, "POST", "/notifications/broadcast", headers=admin, json={
        "role": "student", "title": "Placement briefing", "body": "The briefing starts at ten.", "email": True,
    }).json()
    assert result["recipients"] == 1
    assert request(client, "GET", "/notifications", headers=student).json()["items"][0]["title"] == "Placement briefing"
    while events.send_next():
        pass
    delivery = request(client, "GET", "/email-events", headers=admin).json()["items"]
    assert delivery and {item["status"] for item in delivery} == {"logged"}


def test_admin_account_access_and_audit(client):
    admin = login(client, ADMIN)
    student, student_id = student_account(client, admin)
    user = request(client, "GET", "/auth/me", headers=student).json()
    identifier = user["id"]
    request(client, "PATCH", f"/students/{student_id}/placement", headers=admin, json={"enabled": False})
    assert not request(client, "GET", "/students/me", headers=student).json()["placement_enabled"]
    request(client, "PATCH", f"/users/{identifier}/role", 403, headers=student, json={"role": "admin"})
    request(client, "PATCH", f"/users/{identifier}/active", headers=admin, json={"enabled": False})
    request(client, "GET", "/auth/me", 401, headers=student)
    request(client, "PATCH", f"/users/{identifier}/active", headers=admin, json={"enabled": True})
    student = login(client, STUDENT)
    request(client, "PATCH", f"/users/{identifier}/role", headers=admin, json={"role": "admin"})
    request(client, "GET", "/auth/me", 401, headers=student)
    promoted = login(client, STUDENT)
    assert request(client, "GET", "/auth/me", headers=promoted).json()["role"] == "admin"
    entries = request(client, "GET", "/audit?action=user.role_changed", headers=admin).json()["items"]
    assert len(entries) == 1 and entries[0]["entity_id"] == identifier


def test_concurrent_application_creates_one_record(client, app_db):
    if app_db.dialect.name != "postgresql":
        pytest.skip("Run this concurrency test with TEST_DATABASE_URL.")
    admin = login(client, ADMIN)
    student, _ = student_account(client, admin)
    fill_profile(client, admin, student)
    company, _ = company_account(client, admin)
    job = publish(client, admin, company)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: client.post(f"/api/jobs/{job}/apply", headers=student).status_code, range(2)))
    assert sorted(results) == [201, 409]


def test_company_directory_and_dashboard_registrations(client):
    admin = login(client, ADMIN)
    company = request(client, "POST", "/companies", 201, headers=admin,
                      json={"name": "Campus Analytics", "domain": "Data", "location": "Pune"}).json()
    company_id = company["id"]
    result = request(client, "GET", "/companies?q=Campus%20Analytics", headers=admin).json()
    assert [item["id"] for item in result["items"]] == [company_id]
    request(client, "PUT", f"/companies/{company_id}", headers=admin,
            json={"name": "Campus Analytics", "domain": "Data", "location": "Mumbai"})
    saved = request(client, "GET", f"/companies/{company_id}", headers=admin).json()
    assert saved["location"] == "Mumbai"
    dashboard = request(client, "GET", "/dashboard", headers=admin).json()
    assert dashboard["company_registrations"][0]["id"] == company_id


def test_eligible_and_active_filters_match_dashboard_and_paging(client, app_db):
    admin = login(client, ADMIN)
    student, _ = student_account(client, admin)
    fill_profile(client, admin, student, backlogs=1)
    company, _ = company_account(client, admin)
    criteria = job_body()["criteria"]
    mismatch = publish(client, admin, company, position="Criteria check",
                       criteria={**criteria, "qualifications": "MBA", "passout_year": 2028, "minimum_experience_months": 3})
    details = request(client, "GET", f"/jobs/{mismatch}", headers=student).json()["eligibility"]
    assert details["status"] == "not_eligible"
    for reason in ("qualification", "Graduation year", "backlogs", "experience"):
        assert any(reason in entry for entry in details["reasons"])
    first = publish(client, admin, company, position="First eligibility match",
                    criteria={**criteria, "max_backlogs": 1})
    second = publish(client, admin, company, position="Second eligibility match",
                     criteria={**criteria, "max_backlogs": 1})
    pending = request(client, "POST", "/jobs", 201, headers=company, json=job_body(position="Pending job")).json()["id"]
    result = request(client, "GET", "/jobs?eligible_only=true&limit=1", headers=student).json()
    next_page = request(client, "GET", "/jobs?eligible_only=true&limit=1&page=2", headers=student).json()
    assert result["total"] == next_page["total"] == 2
    assert {result["items"][0]["id"], next_page["items"][0]["id"]} == {first, second}
    assert request(client, "GET", "/dashboard", headers=student).json()["metrics"]["eligible_jobs"] == 2
    request(client, "PATCH", f"/jobs/{second}/opt-out", headers=student, json={"enabled": True})
    assert request(client, "GET", "/jobs?eligible_only=true", headers=student).json()["total"] == 1
    with Session(app_db) as db, db.begin():
        db.get(Job, mismatch).deadline = now() - timedelta(minutes=1)
    active = request(client, "GET", "/jobs?active_only=true", headers=company).json()
    assert {item["id"] for item in active["items"]} == {first, second}
    officer = request(client, "GET", "/dashboard", headers=admin).json()
    assert pending not in {item["id"] for item in officer["jobs"]}


def test_dashboard_queues_and_deadlines(client, app_db):
    admin = login(client, ADMIN)
    student, _ = student_account(client, admin)
    fill_profile(client, admin, student)
    company, _ = company_account(client, admin)
    other, _ = company_account(client, admin, OTHER, "Other firm")
    student_account(client, admin, "pending@college.example.com", "DIT-002", approved=False)

    def get(path, actor=admin):
        return request(client, "GET", path, headers=actor).json()

    def check_queue(actor, metric, path, expected):
        assert get("/dashboard", actor)["metrics"][metric] == get(path, actor)["total"] == expected

    check_queue(admin, "pending_students", "/students?approval=pending", 1)
    job = request(client, "POST", "/jobs", 201, headers=company, json=job_body()).json()["id"]
    request(client, "PATCH", f"/jobs/{job}/review", headers=admin, json={"status": "approved"})
    check_queue(admin, "publishable", "/jobs?status=approved&publishable=true", 1)
    with Session(app_db) as db, db.begin():
        db.get(Job, job).deadline = now() - timedelta(hours=1)
    check_queue(admin, "publishable", "/jobs?status=approved&publishable=true", 0)

    first = publish(client, admin, company, deadline=(now() + timedelta(days=1)).isoformat())
    later = publish(client, admin, company)
    assert [j["id"] for j in get("/dashboard", student)["recommended"]] == [first, later]
    app_id = request(client, "POST", f"/jobs/{first}/apply", 201, headers=student).json()["id"]
    assert [j["id"] for j in get("/dashboard", student)["recommended"]] == [later]
    assert get("/dashboard", student)["applications"][0]["id"] == app_id
    check_queue(company, "review", "/applications?queue=review", 1)
    check_queue(other, "review", "/applications?queue=review", 0)
    request(client, "PATCH", f"/applications/{app_id}/status", headers=company, json={"status": "hr_contacted"})
    check_queue(company, "schedule", "/applications?queue=schedule", 1)
    check_queue(company, "review", "/applications?queue=review", 0)
    assert sum(stage["value"] for stage in get("/dashboard", company)["stages"]) == 1
    with Session(app_db) as db, db.begin():
        for status, result, hours in [
            ("completed", " ", -1), ("scheduled", "", -1), ("rescheduled", "", -1),
            ("cancelled", "", -1), ("completed", "Passed", -1), ("cleared", "", -1),
            ("not_cleared", "", -1), ("scheduled", "", 1),
        ]:
            db.add(Interview(application_id=app_id, status=status, result=result, round_name="Round",
                             location="Office", interview_type="On-site", scheduled_at=now() + timedelta(hours=hours)))
    check_queue(admin, "awaiting_results", "/interviews?awaiting_result_only=true", 3)
    assert get("/interviews?awaiting_result_only=true", other)["total"] == 0
    request(client, "PATCH", f"/applications/{app_id}/status", headers=company, json={"status": "rejected"})
    check_queue(admin, "awaiting_results", "/interviews?awaiting_result_only=true", 0)




def test_campus_cycle(client):
    admin = login(client, ADMIN)
    student, _ = student_account(client, admin)
    company, _ = company_account(client, admin)
    other, _ = company_account(client, admin, OTHER)
    content = "student_code,name,email,college,department,degree,passout_year,cgpa,backlogs\n"
    line = "A1,Test Student,new@college.example.com,Test College,IT,BE,2027,8,0\n"
    request(client, "POST", "/roster", 409, headers=admin, json={"content": content + line * 2, "commit": True})
    request(client, "POST", "/roster", headers=admin, json={"content": content + line, "commit": True})
    assert request(client, "POST", "/roster", headers=admin, json={"content": content + line}).json()[0]["duplicate"]
    job = publish(client, admin, company)
    fill_profile(client, admin, student, verify=False)
    request(client, "POST", f"/jobs/{job}/apply", 422, headers=student)
    profile = fill_profile(client, admin, student)
    request(client, "PUT", "/students/me", 409, headers=student,
            json={"name": "Campus Candidate", "academics": {**profile["academics"], "cgpa": 10}})
    request(client, "GET", f"/drives/{job}", 404, headers=other)
    row = request(client, "POST", f"/jobs/{job}/apply", 201, headers=student).json()
    request(client, "PATCH", f"/applications/{row['id']}/status", headers=admin, json={"status": "selected"})
    offer = request(client, "GET", "/placements", headers=student).json()["items"][0]
    path = f"/placements/{offer['id']}"
    assert offer["status"] == "selected"
    request(client, "PATCH", path, headers=admin, json={"status": "offered", "offered_ctc_lpa": 8})
    request(client, "POST", path + "/decision?decision=accepted", headers=student)
    request(client, "POST", path + "/decision?decision=declined", 409, headers=student)
    request(client, "PATCH", path, headers=admin, json={"status": "joined", "joining_date": offer["selection_date"]})
    totals = request(client, "GET", "/reports/outcomes?status=joined", headers=admin).json()
    assert list(totals.values()) == [1, 1, 1, 1, 1, 1]
    assert "1,1,1,1,1,1" in request(client, "GET", "/reports/outcomes?status=joined&export=true", headers=admin).text

    second = publish(client, admin, company, position="Second role")
    application = request(client, "POST", f"/jobs/{second}/apply", 201, headers=student).json()
    request(client, "PATCH", f"/applications/{application['id']}/status", headers=admin, json={"status": "selected"})
    new_offer = request(client, "GET", "/placements?status=selected", headers=student).json()["items"][0]
    request(client, "PATCH", "/placements/" + new_offer["id"], headers=admin, json={"status": "offered"})
    summary = request(client, "GET", "/reports/outcomes", headers=admin).json()
    assert summary["Offers issued"] == 2 and summary["Unique selected"] == 1
