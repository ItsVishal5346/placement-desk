# Operations and user guide

## Environment

| Setting | Purpose |
| --- | --- |
| `ENVIRONMENT` | `development`, `test`, or `production`. Demo seeding requires development |
| `DATABASE_URL` | SQLAlchemy URL, normally `postgresql+psycopg://user:password@host:5432/database` |
| `JWT_SECRET` | Unique random signing secret, at least 32 characters |
| `TOKEN_MINUTES` | Session lifetime, 120 minutes by default |
| `FRONTEND_ORIGIN` | Allowed origin and base for password links. Use the real HTTPS origin in production |
| `CAMPUS_TIMEZONE` | IANA timezone for placement dates and daily metrics, default `Asia/Kolkata` |
| `STORAGE_DIR` | Absolute or backend-relative path for private uploads |
| `MAX_UPLOAD_BYTES` | Per-file limit, 5 MiB by default |
| `SMTP_HOST`, `SMTP_PORT` | SMTP server and port. Set both the host and sender to enable sending |
| `SMTP_SENDER`, `SMTP_USER`, `SMTP_PASSWORD` | Sender and optional SMTP credentials |
| `SMTP_MODE` | `starttls`, `ssl`, or local-only `plain` |
| `VITE_API_BASE_URL` | Optional build-time API base path. Default `/api` |
| `API_PROXY_TARGET` | Optional Vite development API target. Default `http://127.0.0.1:8000` |
| `VITE_ENABLE_DEMO` | Set `true` only for a production-mode build intended for a local demo |
| `TEST_DATABASE_URL` | Optional PostgreSQL database for the integration suite |

## Deployment

### Docker Compose

1. Create a root `.env` from `.env.example`. Set distinct random hex values for the database password and JWT secret.
2. Set `PLACEMENT_ENVIRONMENT=production` and `FRONTEND_ORIGIN=https://placements.your-college.edu` for a live service. Configure a verified SMTP sender and TLS settings.
3. Start services with `docker compose up --build -d`. The API container runs Alembic before accepting traffic.
4. Create the first officer in the empty database with `docker compose exec api python -m app.seed admin --email officer@your-college.edu --name "Placement Officer"`.
5. Route the public HTTPS origin through your TLS reverse proxy to the Compose web listener on `127.0.0.1:8080`. Set the proxy IP and rate limits according to your network topology.
6. Check `/api/health`, sign in as the officer, and confirm that the email worker can send an internal test notification through the configured relay.
7. Back up the PostgreSQL database and private upload volume together. Restrict backup access because both contain student or hiring information.

The PostgreSQL and API services are internal to the Compose network. Nginx serves the SPA and forwards `/api`. The reverse proxy upload limit is 6 MiB by default. Update it alongside the API file size limit if requirements change. The included Nginx configuration applies a request rate limit to authentication routes.

### Separate services

Use `npm ci && npm run build` in `frontend`. Serve `frontend/dist` from your web server with fallback to `index.html` for client routes and reverse proxy `/api` to FastAPI. Install `backend/requirements.txt` in the API runtime. Set backend environment variables using the deployment's secret store. Run `python -m alembic upgrade head` as a deployment step, then start Uvicorn and a separate `python -m app.services.events` worker. Mount a persistent private upload directory shared by all API instances.

## Student guide

1. Open **Student registration** or follow the invitation link from your placement cell. Sign in to check your registration decision.
2. Open **My profile** and fill the required personal and academic information. Use **Skills & projects** and **Resume & photo** to add details and files.
3. Open **Job openings** and use filters for position, employer, domain, city, package, qualification, employment type, or skills.
4. Open a job to see eligibility reasons, preferred matches, the deadline, and **Apply for this job**. Use **Opt out of this job** to pause consideration for that opening.
5. Open **Applications** for your stage timeline and withdrawal. Open **Interviews** for scheduled rounds and published outcomes. Open **Placement history** to see offers and joining details.
6. Open **Settings** to opt out of the entire placement process or rejoin. Open **Notifications** for new openings and status changes.

## Placement officer guide

1. Open **Students** and **Companies** to review pending registrations. Use **Invite student** to create a pre-approved student and receive a one-time link.
2. Open a student to edit profile information or toggle placement eligibility. Use **Users and roles** to modify account access and assign a workspace role.
3. Open **Job openings** to create a requirement or review a company submission. Approve and publish in separate steps. Close published jobs when application intake is complete.
4. Open a job's **Evaluate students** view to filter backend eligibility results. Open **Applications** to shortlist, record stages, and add interview rounds or recruiter notes.
5. Select or reject a candidate from their application. Use **Placement history** to update offers and joining status.
6. Use **Company visits** to record discussions, set follow-ups, and allow recruiters to attach photos. Archive a company from its profile to end recruiter access and close published jobs.
7. Use **Reports** for filtered CSV, XLSX, and PDF downloads, **Notifications** for role-targeted or individual notices, and **Audit log** to review administrative history.

## Recruiter guide

1. Register through **Recruiter registration**. Use **Company profile** to update company and HR information while waiting for the placement cell's approval.
2. Open **Job openings** to submit a requirement with deadline, compensation, and eligibility. To reuse an older opening, choose **Repost** and set a new deadline.
3. Open **Applications** to review candidates who applied to your jobs, download permitted resumes, and record notes or hiring stages.
4. Schedule interviews from an active application. Change dates and record internal feedback and candidate-visible results from **Interviews**.
5. View placements in **Placement history** and visits in **Company visits**. Upload visit photos when the placement officer has enabled uploads for that visit.

## Deployment boundaries

- File storage uses a private filesystem volume. Multi-instance deployments need a shared volume or a storage adapter.
- Development mail mode records email events with status `logged`. SMTP credentials are required to deliver reset and invitation emails to a real inbox.
- Role permissions use the three application roles. Individual admission and hiring decisions remain with placement staff.
- Run PostgreSQL migrations before serving the application. Keep demo data in a dedicated development database.

