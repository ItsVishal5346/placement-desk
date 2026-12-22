# Placement Desk redesign and functionality audit

The redesign uses the existing React, FastAPI, and PostgreSQL project. It adds a navy and indigo design system, role-specific navigation, four responsive workspace layouts, and shared components for tables, forms, loading skeletons, toasts, errors, and dialogs. The public pages reuse the existing campus image.

## Page and feature checklist

| Area | Redesigned screens and controls | Verification |
| --- | --- | --- |
| Public and account access | Landing, about, sign-in, student registration, company registration, forgot password, and password reset. Role registration links, workflow anchors, required fields, demo email selection, password visibility, and session-expiry feedback | Browser sign-up and sign-in, live account checks, Vitest, and Pytest invitation/reset coverage |
| Student | Dashboard, profile, academics, professional details, skills, projects, certifications, résumé and photo, and placement settings. Profile completion, add/edit/remove actions, uploads, and the opt-out confirmation | Browser registration, approval, personal and academic saves, skill and project creation, résumé preview, and navigation. Pytest profile, files, and participation rules |
| Placement officer | Dashboard, student directory and approval, invitation and profile edit, company directory and review, eligibility evaluation, user roles, audit log, reports, and email events. Searches, filters, actions, and permission-aware views | All officer sidebar routes checked in browser. Browser approval and company creation/edit. Pytest permissions, invitations, eligibility, and exports |
| Recruiter | Dashboard, company profile, job requirements, applicants, applicant records, interview editing, hiring history, and company visits. Company-scoped views and role-specific shortcuts | All recruiter sidebar routes checked in browser. Browser requirement submission, shortlisting, two-round scheduling, and feedback update. PostgreSQL isolation and scoped history tests |
| Jobs | Jobs list, job details, create/edit/repost, and eligibility evaluation. Search, status, eligible and active filters, removable filter selections, and grouped job form | Full browser submission, officer approval and publication, and eligible application. Pytest matching rules, opt-out, expired jobs, and filter pagination |
| Applications | Applicant list, individual details, résumé access, stage history, shortlisting, notes, withdrawal, and selection/rejection | Browser application, shortlisting, and selection. PostgreSQL duplicate, withdrawal, rejection, note privacy, and officer-only selection checks |
| Interviews | Upcoming and past rounds, linked applications, schedule and edit dialogs, and role-scoped results | Browser scheduling of two rounds and mobile interview feedback update. Pytest checks student scope and internal feedback privacy |
| Placements | Placement and hiring history, offer filters, date range, company and candidate search, and placement detail/edit dialogs | Browser searched for the selected candidate and opened the resulting offer. Pytest checked company, name, and ID search and recruiter scope |
| Notifications | Dashboard previews, inbox, unread filter, mark one/all, admin compose, and delivery log | Browser received selection notice and marked the inbox read. PostgreSQL notification generation, delivery log, broadcasts, and ownership checks |
| Company visits | Visit list, create/detail/edit forms, company selector, and visit photographs | Browser created and edited a visit. Pytest exercised image upload, download, deletion, and recruiter authorization |
| Reports | Company, status and date filters, with CSV, Excel, and PDF actions | Browser report route loaded. Pytest exercised all three formats and date filtering |

## Shared control audit

| Control | Expected behavior |
| --- | --- |
| Role navigation, dashboard links, and action cards | Open a real route appropriate to the role. Informational metrics are plain cards when there is no equivalent filtered view |
| Search, selections, and pagination | Send the selected filters through the Axios API client. Clear search resets results. Filters reset pagination. A page that becomes empty after a mutation returns to the last populated page |
| Tables | Preserve row labels and actions in a stacked mobile layout. Menu, table, and dialog controls can be reached with the keyboard |
| Forms and errors | Native and React Hook Form validation precede submission. Save buttons guard pending operations. A failed save keeps entered values and shows the server error or a retryable fallback |
| Confirmations and feedback | Destructive actions have confirmation dialogs. Mutation success messages and upload toasts follow API success. Dialogs block dismissal during form submission |
| Upload, preview, and download | Submit multipart files through the authenticated file endpoints. The PDF preview uses a short-lived local object URL. Private image errors provide a retry |
| Notifications | Unread changes refresh the navigation badge after the API confirms the update |
| Session and role protection | Axios adds the tab-scoped bearer token to protected requests. An expired session clears the token and returns to sign-in. Temporary session checks can be retried. The API enforces role and ownership independently |

## Bugs and integration fixes

- Standardized Python 3.11 role checks against the persisted string values and applied the same validation at login and on authenticated requests. Inactive accounts, invalid roles, and unapproved officers cannot establish or reuse a session.
- Removed the development password from the browser bundle. Demo buttons fill only email addresses.
- Added student eligibility and recruiter active-opening filters to the existing jobs endpoint and aligned the dashboard links with those filters.
- Returned real company registrations and scoped recruiter hiring records from the existing dashboard endpoint. The officer's recently published list now uses publication time.
- Fixed placement search for company name and candidate ID. Added a details dialog that uses the returned placement record.
- Updated the signed-in name from the successful profile response, avoiding a redundant request that could report a committed save as failed.
- Fixed unread badges after notification mutations and automatic page recovery when the last row on a filtered page disappears.
- Added a render error boundary and retryable session, resource, and file errors.

## Verification

| Check | Result |
| --- | --- |
| Production build | TypeScript check and Vite build passed |
| Frontend tests | 6 Vitest tests passed |
| Backend tests | 16 Pytest tests passed on Python 3.11 and PostgreSQL 18 |
| Live integration | OpenAPI checked at the existing server. All three existing demo accounts logged in, passed 28 protected reads in total, and logged out. Post-logout requests were rejected |
| Browser workflow | Student registration and approval, profile edits, company and visit creation/edit, recruiter submission, officer publication, student application, shortlisting, two interview rounds, interview result, selection, placement details, and notification read state |
| Desktop 1440 × 900 | Public landing and all 12 officer sidebar pages checked. No page-level horizontal overflow |
| Laptop 1366 × 768 | All 8 student sidebar pages and the application flow checked. No page-level horizontal overflow |
| Tablet 768 × 1024 | Recruiter navigation and applicant workflow checked. No page-level horizontal overflow |
| Mobile 390 × 844 | All 8 recruiter sidebar pages, drawer open and Escape, mobile tables, and interview editing checked. No page-level horizontal overflow |
| Network and console | Vite proxy and direct FastAPI CORS preflight passed. No captured console errors or warnings during the completed browser workflow and role route checks |

Browser writes and automated tests used an isolated QA database. The existing demo database was used for sign-in and live endpoint checks. The native browser file picker stalled during the résumé check. Multipart upload and file retrieval passed over the isolated Vite/API connection, and the uploaded PDF opened from the browser résumé panel. Visit photo operations and report downloads were checked through the API. Pytest reported a Starlette deprecation warning about its HTTPX test adapter.

