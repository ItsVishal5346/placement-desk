# Placement Desk

Placement Desk is a full-stack campus recruitment platform that follows a student from job eligibility through interviews, offers, and joining.

- **Students** discover eligible openings, apply, track interview rounds, and respond to offers.
- **Recruiters** review candidates by hiring stage, schedule interviews, and record results.
- **Placement officers** verify academic records, approve job postings, coordinate campus drives, and export placement outcomes.

Built with React, TypeScript, Vite, Tailwind CSS, FastAPI, SQLAlchemy, Alembic, and PostgreSQL. The local portfolio demo uses fictional records and includes a role preview and a guided hiring walkthrough.

## Portfolio tour

Choose **Explore the preview** on the public page. Switch between Student, Recruiter and Placement officer with the arrow keys, Home or End. All three views use one fictional Orbit Labs opening. This read-only example works without signing in. The signed-in workspaces use server data.

![Placement Desk with the student eligibility preview](docs/landing-page.png)

| Workspace | Desktop | Mobile (390 px) |
| --- | --- | --- |
| Public | [Preview](docs/landing-page.png) | [Preview](docs/mobile-preview.png) |
| Sign in | [Local demo accounts](docs/login.png) | [Sign in](docs/mobile-login.png) |
| Student | [Deadlines and interviews](docs/student-dashboard.png) · [Eligibility](docs/jobs.png) · [Offer](docs/student-offer.png) | [Student dashboard](docs/mobile-student.png) |
| Recruiter | [Stage filters](docs/recruiter-pipeline.png) | [Hiring tasks](docs/mobile-recruiter.png) |
| Placement officer | [Action queue](docs/officer-dashboard.png) | [Approvals](docs/mobile-officer.png) |

The [PD symbol](frontend/public/symbol.svg), [wordmark](frontend/public/wordmark.svg) and [favicon](frontend/public/favicon.svg) are editable SVGs. [View the size check](docs/brand.png).

## Project Demo

Open [the local reviewer demo](http://127.0.0.1:5180) after startup. Use independently opened tabs for each role. The seeded password is `PlacementDemo2026!`.

| Role | Email | Try this |
| --- | --- | --- |
| Placement officer | admin@placementdesk.example.com | Verify students and publish jobs |
| Recruiter | company@placementdesk.example.com | Review Asterbyte Labs applicants |
| Student | student1@placementdesk.example.com | Apply as Rohit Patil |
| Student with a pending offer | student3@placementdesk.example.com | Review the Graduate Software Engineer offer |

### Start a fresh review

With the dependencies and local PostgreSQL connection configured below, use two PowerShell terminals at the repository root. The demo uses a fresh schema on every run, removes it on normal shutdown and keeps uploads in a separate folder. It reads `backend/.env` or an explicit `DEMO_DATABASE_URL`. The database role needs permission to create schemas.

```powershell
# Terminal 1
.\backend\.venv\Scripts\python.exe backend/demo.py
```

```powershell
# Terminal 2
cd frontend
$env:API_PROXY_TARGET = 'http://127.0.0.1:8010'
npm.cmd run dev -- --host 127.0.0.1 --port 5180
```

### Five-minute walkthrough

1. **Officer** — Open Jobs awaiting review, approve **Platform Engineering Fellow**, then choose Publish opening, select Published and confirm. Schedule a drive with a future date and venue.
2. **Student** — Find that job under Explore jobs. Rohit qualifies through verified academics and Python. Apply and open the application history. Compare with **Frontend Engineering Intern**, which requires React.
3. **Recruiter** — Open the same job, mark Rohit present and click his name. Shortlist him through Update stage and schedule an interview. Open View interview records, edit the round, set Cleared and enter a student-visible result.
4. **Officer** — Select Rohit from the application for this position using Update stage. Choose View placement and Issue offer. **Student** — Open Review offers, click the position and confirm acceptance.
5. **Officer** — Record joining in Placement history. Filter Reports by Asterbyte Labs and Joined. Compare the summary with Export totals CSV. Accepted includes joined offers. Unique selected and students joined count each student once.

For onboarding, open **Students → Import CSV**, preview the [sample roster](frontend/public/roster.csv), confirm and save the activation links before closing the dialog. Activate accounts in separate private sessions. Review marks and verify the saved record. Students add phone and city before applying. Verified marks are locked. Students can request corrections, and an officer can edit and verify the updated record.

### How it works

FastAPI checks eligibility again at application time. Recruiter queries follow the application’s job to the signed-in company. The drive uses those same applications and interview rounds. Editing a result updates the interview record. Students see the published result in Interviews, while the API restricts recruiter notes and internal feedback to authorized staff.

Selection creates a placement. The officer issues the offer, the student decides and the officer records joining. A row lock and a status check prevent repeated decisions. The database commits the decision, audit event and notifications together. The officer dashboard and summary CSV share a query. A status or selection-date filter limits the application count to matching placements.

![Placement officer dashboard](docs/officer-dashboard.png)

## Run in VS Code on Windows

Use Python 3.11 or 3.12, Node.js 22.12 or newer and a running PostgreSQL server.

### New installation

Create a local database in psql as a database administrator.

```sql
CREATE ROLE placement LOGIN;
\password placement
CREATE DATABASE placementdesk OWNER placement;
```

Use a random hex password or percent-encode any special characters in the connection URL. Run the following from the repository root.

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
cd ../frontend
npm.cmd ci
```

Set `DATABASE_URL` to your local postgresql+psycopg connection and paste the generated value into `JWT_SECRET` in backend/.env. Use `ENVIRONMENT=development`. For an isolated session follow **Start a fresh review** above.

### Existing installation and persistent development data

From the repository root run migrations before starting the API. Existing academic records require verification for new applications. Earlier placements keep their status. Only newly recorded milestones have precise timestamps.

```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

For an empty development database, run `python -m app.seed demo` in the backend environment after migration to create 10 fictional students, 5 companies, 8 jobs and recruitment records. For a blank installation, provision an officer with `python -m app.seed admin --email officer@college.edu --name "Placement Officer"`. The CLI prompts for the password.

In another fresh terminal run the frontend.

```powershell
cd frontend
npm.cmd run dev
```

Open [Placement Desk](http://localhost:5173), [API health](http://127.0.0.1:8000/api/health) or [Swagger UI](http://127.0.0.1:8000/api/docs). Run the optional email worker from the backend environment with `python -m app.services.events`. Without SMTP it records local events. The isolated demo uses in-app notifications.

## Testing

```powershell
# In backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m alembic check

# In frontend
npm.cmd run test
npm.cmd run build
```

Set `TEST_DATABASE_URL` to a dedicated PostgreSQL database for integration tests. Tests use individual schemas. The fallback is in-memory SQLite.

## Project structure and documentation

- `backend/app` contains models, security, API routers and eligibility and notification services. Alembic migrations live in `backend/alembic/versions`.
- `frontend/src` contains role dashboards, forms and routes. `campus.tsx` implements roster import, academic review, drives and outcome summaries.
- [Architecture and eligibility](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)
- [Workflow and database diagrams](docs/DIAGRAMS.md)
- [Docker Compose, deployment and role guides](docs/OPERATIONS.md)
- [Previous redesign checks](docs/REDESIGN-QA.md)
