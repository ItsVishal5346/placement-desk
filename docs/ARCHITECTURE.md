# Project synopsis and system design

## Abstract

Placement Desk is a full-stack campus placement CRM. It keeps student profiles, recruiter requirements, eligibility decisions, application timelines, interviews, and hiring records in a shared database. Each participant works through an account with access limited to their role and records.

## Introduction and problem statement

A placement cell may coordinate candidate records through spreadsheets, individual email threads, and separate interview schedules. This makes it difficult to establish the current stage of an application, apply the same eligibility rules to every student, and recall hiring outcomes by department and company.

Placement Desk centralizes those workflows. Students manage the data used to evaluate them. Recruiters submit jobs and manage their own applicants. Placement officers approve registrations, control job publication, record final selection, and report campus outcomes.

## Objectives and scope

| Objective | Implemented workflow |
| --- | --- |
| Maintain candidate data | Personal, academic, and professional sections with skills, projects, certifications, private resume, and profile photograph |
| Maintain recruiter data | Company registration and approval, company and HR profiles, jobs, hiring history, visits and photographs |
| Run a placement cycle | Approve candidate and company access, review and publish jobs, show eligibility, accept applications, track stages and interviews, record offers |
| Give participants status visibility | Role-specific dashboards, timestamped application history, personal notifications, and SMTP email events |
| Report activity | Company and department breakdowns, placement trends, filters, and CSV, Excel, and PDF exports |
| Protect academic and hiring records | Role and ownership checks, revocable sessions, one-time tokens, private uploads, and audit events |

Advantages include a consistent eligibility decision across the UI and API, one application timeline for all authorized roles, and historical records preserved when a company is archived.

## Environment requirements

A typical local demonstration can run on a four-core system with 8 GB RAM and about 2 GB of free working space. The software stack uses Python 3.12, Node.js 22.12 or newer, a PostgreSQL server, and a modern browser. Docker Compose is an optional runtime. PostgreSQL is the application database. SQLite provides a fast test mode.

## Architecture and data flow

```mermaid
flowchart LR
  Browser["React + Vite workspace"] -->|"JSON, multipart, downloads"| API["FastAPI REST API"]
  API --> Auth["JWT session + role / ownership checks"]
  API --> Logic["Eligibility, hiring, and reporting services"]
  Auth --> PG[("PostgreSQL")]
  Logic --> PG
  API --> Storage[("Private file volume")]
  Worker["Email worker"] -->|"Claim queued events"| PG
  Worker --> SMTP["Configured SMTP relay"]
```

- React Router selects page layouts. Axios supplies the session token and React Hook Form validates form inputs. Tailwind and shared CSS provide responsive layouts. Recharts uses statistics returned by the API.
- FastAPI separates routing, schemas, session checks, eligibility, and background email delivery. SQLAlchemy manages relational writes and Alembic manages the schema.
- Each business operation validates inputs and ownership before mutation. Significant writes, history entries, notification rows, and email events share the relevant transaction.
- Files are stored under random keys on a private disk or persistent volume. The metadata table associates each file with its owner. The API checks ownership before streaming a download.
- The independently started SMTP worker claims queued records, tracks attempts, and records whether SMTP accepted the message or development mode logged it.

## Functional requirements

| Role | Key actions |
| --- | --- |
| Student | Register or accept invitation, complete profile, upload documents, view openings, evaluate eligibility, apply or opt out, track interviews, view own offers |
| Placement officer | Approve or reject registrations, invite students, manage directories and access, review requirements, publish jobs, shortlist and schedule, select candidates, maintain visits, send notices, export reports, review audit logs |
| Recruiter | Register, edit company profile, submit and repost requirements, view own applicants and applicable resumes, add internal notes, move stages, schedule rounds, view hiring records and authorized visits |

## Non-functional requirements and decisions

- PostgreSQL foreign keys and unique indexes are used for referential integrity and duplicate prevention. Row locks serialize competing workflow changes, including applications to the same opening.
- Pages with growing collections use filters and pagination. Exact eligibility filtering scans matching profiles in batches. Student recommendations evaluate currently open published jobs.
- JWTs identify revocable server-side sessions. Credentials are hashed with Argon2. Password links expire, are consumed once, and revoke prior sessions after use.
- The frontend keeps the access token in tab-scoped session storage. Session duration is configurable. The application uses a fresh sign-in after expiry.
- Uploaded resumes use PDF validation and an authenticated download. Images are validated and re-encoded before storage.
- Company access is ownership-based. Applicant cards expose recruiting details, and a resume requires an application to that company. Internal notes and interview feedback stay within authorized recruiter and placement workspaces.
- The design uses fixed Student, Placement officer, and Recruiter roles. Admin assignment and account deactivation are audited. Students and recruiters need a matching linked profile when assigned that role.
- Operational dates use the campus timezone. Interview and deadline inputs use the browser's local time and are stored as timezone-aware timestamps.

## Eligibility and workflow rules

The rule engine checks approval, active participation, mandatory profile fields, qualification, specialization or department, passout year, CGPA, percentage, backlogs, skills, experience, candidate city, and certifications. A general degree criterion such as BE matches a qualification like BE AI & DS. Department and city entries are accepted alternatives. Listed mandatory skills and certifications must all match, and each configured grade threshold applies independently. Preferred skills are returned as matches without affecting eligibility.

Phone, city, college, department, qualification or degree, graduation year, a CGPA or percentage, and a backlog count are mandatory before applying. Skills or certifications become mandatory when the job requires them. Profile completion also measures enrichment fields such as resume, photo, projects, skills, certifications and domain.

A recruiter submits a pending requirement. A placement officer approves or rejects it and separately publishes an approved job. Publishing creates notifications for eligible students. Closing, expiry, individual opt-out, and placement-wide opt-out block new applications. Withdrawal closes the affected application and cancels its upcoming rounds. Stage updates move forward through the pipeline. Selection is finalized by a placement officer and creates a unique offer record. Rejection and withdrawal create no placement.

## PostgreSQL schema

All business records have application-generated identifiers and creation timestamps. Primary keys, foreign keys, timestamps, searchable columns, and uniqueness constraints are defined in the [Alembic revision](../backend/alembic/versions/0001_initial_placement_schema.py).

| Table | Purpose and relationships |
| --- | --- |
| `users` | Unique email, name, password hash, active flag, approval and role |
| `auth_sessions` | Many sessions per user, expiry and revocation |
| `credential_tokens` | Many invitation or reset digests per user, with expiry and consumption |
| `students` | One profile per student account, unique college student code and participation settings |
| `student_academics` | One academic profile per student with grades and academic history |
| `student_skills` | Many unique skill/type pairs per student |
| `student_projects`, `student_certifications` | Many project and certification records per student |
| `companies` | Unique company code, company and HR contacts, approval and archival state |
| `company_users` | One company membership per recruiter account, many recruiter accounts per company |
| `jobs` | Many openings per company with deadline, publication, and review state |
| `job_eligibility_criteria` | One criteria record per job |
| `job_opt_outs` | Unique per-student, per-job opt-out |
| `applications` | Unique student and job pair, current pipeline stage |
| `application_status_history` | Multiple timestamped stage events per application with actor and comment |
| `applicant_notes` | Multiple private notes per application with author |
| `interviews` | Multiple rounds per application. Student, company and job are derived from the application |
| `placements` | One offer per selected application, selection and joining dates, compensation and remarks |
| `company_visits` | Multiple visits per company with HR discussion, follow-up and upload permission |
| `uploaded_files` | File name, type, size, private key, and student/company/visit ownership |
| `notifications` | Personal inbox entries and read timestamps |
| `email_events` | SMTP outbox with delivery state and attempt count |
| `audit_logs` | Actor, operation, target record, timestamp, and detail |

```mermaid
erDiagram
  USERS ||--o{ AUTH_SESSIONS : opens
  USERS ||--o{ CREDENTIAL_TOKENS : receives
  USERS ||--o| STUDENTS : owns
  USERS ||--o| COMPANY_USERS : joins
  COMPANIES ||--o{ COMPANY_USERS : has
  STUDENTS ||--o| STUDENT_ACADEMICS : has
  STUDENTS ||--o{ STUDENT_SKILLS : has
  STUDENTS ||--o{ STUDENT_PROJECTS : lists
  STUDENTS ||--o{ STUDENT_CERTIFICATIONS : holds
  COMPANIES ||--o{ JOBS : posts
  JOBS ||--|| JOB_ELIGIBILITY_CRITERIA : defines
  STUDENTS ||--o{ APPLICATIONS : submits
  JOBS ||--o{ APPLICATIONS : receives
  STUDENTS ||--o{ JOB_OPT_OUTS : records
  JOBS ||--o{ JOB_OPT_OUTS : receives
  APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORY : records
  APPLICATIONS ||--o{ APPLICANT_NOTES : has
  APPLICATIONS ||--o{ INTERVIEWS : schedules
  APPLICATIONS ||--o| PLACEMENTS : leads_to
  COMPANIES ||--o{ COMPANY_VISITS : hosts
  STUDENTS o|--o{ UPLOADED_FILES : owns
  COMPANIES o|--o{ UPLOADED_FILES : owns
  COMPANY_VISITS o|--o{ UPLOADED_FILES : contains
  USERS ||--o{ NOTIFICATIONS : receives
  USERS o|--o{ AUDIT_LOGS : acts
```

## Development phases

| Phase | Project artifacts |
| --- | --- |
| Requirements and system design | Role matrix, workflows, ER model, and [UML views](DIAGRAMS.md) |
| Runtime and database | Vite, FastAPI, PostgreSQL, first Alembic migration and demo seed |
| Authentication and profiles | Registration, invitations, reset, role enforcement, and private files |
| Recruitment workflows | Directory review, job approval, eligibility, applications, interviews, placements, and visits |
| Analytics and operations | Notifications, email worker, audit log, reports, and database-driven dashboards |
| Integration and QA | React controls, Pytest PostgreSQL tests, Vitest tests, production frontend build, and browser checks |

