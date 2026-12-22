# REST API reference

All paths use the `/api` prefix. OpenAPI is served at `/api/openapi.json` and interactive documentation at `/api/docs`. Protected calls require `Authorization: Bearer <access_token>`. List responses contain `items`, `total`, `page`, and `limit`. Notification lists add `unread`. Most lists use a default page size of 20 and allow up to 100. Files use multipart upload and authenticated binary download.

Use `q` on searchable endpoints. Timestamps use ISO 8601 with a timezone. Calendar-only dates use ISO date format. `401` indicates an invalid session, `403` a role restriction, `404` an unavailable record, `409` a duplicate or invalid workflow change, `413` an upload size violation, `422` validation or eligibility errors, and `503` database health failure.

## Authentication and accounts

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/health` | Public database readiness |
| POST | `/auth/register/student` | Public, creates pending student |
| POST | `/auth/register/company` | Public, creates pending company and recruiter |
| POST | `/auth/invite/student` | Admin, creates approved student and one-time link |
| POST | `/auth/login` | Public, returns JWT and user |
| GET | `/auth/me` | Authenticated user |
| POST | `/auth/logout` | Revokes caller's session |
| POST | `/auth/forgot` | Public, generic response and eligible reset email |
| POST | `/auth/reset` | Public, one-time token and new password |
| GET | `/users` | Admin account directory |
| PATCH | `/users/{id}/active` | Admin account activation or deactivation |
| PATCH | `/users/{id}/role` | Admin role assignment |

## Student and company directory

| Method | Path | Scope |
| --- | --- | --- |
| GET, PUT | `/students/me` | Student reads or updates own profile |
| PATCH | `/students/me/opt-out` | Student sets own placement opt-out |
| GET | `/students` | Admin, with approval, department, year, and search filters |
| GET, PUT | `/students/{id}` | Admin reads or updates a student |
| PATCH | `/students/{id}/approval` | Admin reviews student registration |
| PATCH | `/students/{id}/placement` | Admin enables or disables eligibility |
| GET, PUT | `/companies/me` | Recruiter reads or updates own company |
| GET, POST | `/companies` | Admin lists or adds companies |
| GET, PUT, DELETE | `/companies/{id}` | Admin manages or archives a company |
| PATCH | `/companies/{id}/approval` | Admin reviews company registration |

## Jobs, applications, and hiring

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/jobs` | Published open jobs for students, own jobs for recruiters, all for admin |
| POST | `/jobs` | Admin or approved recruiter submits requirement |
| GET | `/jobs/{id}` | Role-scoped details and eligibility for student |
| PUT | `/jobs/{id}` | Admin or approved owner edits a reviewable requirement |
| PATCH | `/jobs/{id}/review` | Admin reviews, publishes, or closes an opening |
| GET | `/jobs/{id}/eligible-students` | Admin eligibility results and reasons |
| PATCH | `/jobs/{id}/opt-out` | Student sets own job opt-out |
| POST | `/jobs/{id}/apply` | Eligible student submits one application |
| GET | `/applications` | Own, company-scoped, or admin application list |
| GET | `/applications/{id}` | Authorized application detail and timeline |
| POST | `/applications/{id}/withdraw` | Student withdraws own active application |
| PATCH | `/applications/{id}/status` | Admin or approved recruiter advances owned applications. Selection requires admin |
| POST | `/applications/{id}/notes` | Admin or approved recruiter adds internal note |
| POST | `/applications/{id}/interviews` | Admin or approved recruiter schedules a round |
| GET | `/interviews` | Scoped list with upcoming/history filter |
| PUT | `/interviews/{id}` | Admin or approved recruiter updates a round |
| GET | `/placements` | Scoped offer and placement history |
| PATCH | `/placements/{id}` | Admin updates compensation, status and joining information |

Job filters include `company_id`, `company`, `position`, `domain`, `location`, `skill`, `qualification`, `employment_type`, `min_ctc`, and recruiter/admin job `status`. Applications accept `job_id`, `company_id`, and `status`. Placements accept `company_id`, `status`, `date_from`, and `date_to`.

Students can use `eligible_only=true` to see matching openings, excluding those they opted out of. Placement officers and recruiters can use `active_only=true` to see published openings with a future deadline. Placement search matches position, company, candidate name, or candidate ID within the caller's scope.

## Visits and files

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/visits` | Admin or approved recruiter, company-scoped |
| POST | `/visits` | Admin creates visit |
| GET | `/visits/{id}` | Admin or visit's approved recruiter |
| PUT | `/visits/{id}` | Admin edits visit |
| PUT | `/files/student/{kind}` | Resume or photo. Student owns file, admin supplies `student_id` |
| PUT | `/files/company/logo` | Recruiter owns company, admin supplies `company_id` |
| POST | `/files/visit/{id}` | Admin or approved recruiter with upload permission |
| GET | `/files/{id}` | Authorized owner, placement officer, or eligible recruiter resume access |
| DELETE | `/files/{id}` | Admin or permitted uploader removes visit photo |

Student file kinds are `resume` and `student_photo`. File forms use the multipart field `file`.

## Dashboard, notifications, and reporting

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/dashboard` | Metrics and activity scoped to current role, including officer company registrations and recruiter hiring history |
| GET | `/notifications` | Personal inbox, optional `unread_only` filter |
| POST | `/notifications/{id}/read` | Marks a personal notification as read |
| POST | `/notifications/read-all` | Marks all personal notifications as read |
| POST | `/notifications/broadcast` | Admin targets active users, a role, or an individual |
| GET | `/email-events` | Admin reads delivery metadata |
| GET | `/audit` | Admin reads audit events, optional `action` filter |
| GET | `/reports/placements` | Admin export with `format=csv\|xlsx\|pdf`, `company_id`, `date_from`, `date_to`, `status` |

