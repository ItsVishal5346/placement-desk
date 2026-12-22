import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth-context'
import { CompaniesPage, CompanyProfile } from './companies'
import { FeedbackProvider, PageErrorBoundary } from './feedback'
import { ApplicationPage, ApplicationsPage, InterviewsPage, PlacementsPage } from './hiring'
import { EligibilityPage, JobDetail, JobEditor, JobsPage } from './jobs'
import { AuditPage, EmailEventsPage, NotificationsPage, ReportsPage, UsersPage, VisitDetail, VisitNew, VisitsPage } from './operations'
import { About, AuthPage, Landing } from './public-pages'
import { RequireRole, Shell } from './shell'
import { StudentProfile, StudentSettings, StudentsPage } from './students'
import { Loading } from './ui'
import './styles.css'

const DashboardPage = lazy(() => import('./dashboard').then(module => ({ default: module.DashboardPage })))

function App() {
  const location = useLocation()
  useEffect(() => {
    const anchor = document.getElementById(location.hash.slice(1))
    if (anchor) anchor.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [location.pathname, location.hash])
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/about" element={<About />} />
    <Route path="/login" element={<AuthPage key="login" mode="login" />} />
    <Route path="/register/:role" element={<AuthPage key={location.pathname} mode="register" />} />
    <Route path="/forgot-password" element={<AuthPage key="forgot" mode="forgot" />} />
    <Route path="/reset" element={<AuthPage key="reset" mode="reset" />} />
    <Route element={<Shell />}>
      <Route path="/dashboard" element={<Suspense fallback={<Loading />}><DashboardPage /></Suspense>} />
      <Route path="/jobs" element={<JobsPage />} />
      <Route path="/jobs/:id" element={<JobDetail key={location.pathname} />} />
      <Route path="/applications" element={<ApplicationsPage />} />
      <Route path="/applications/:id" element={<ApplicationPage key={location.pathname} />} />
      <Route path="/interviews" element={<InterviewsPage />} />
      <Route path="/placements" element={<PlacementsPage />} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route element={<RequireRole roles={['student']} />}>
        <Route path="/profile" element={<StudentProfile />} />
        <Route path="/settings" element={<StudentSettings />} />
      </Route>
      <Route element={<RequireRole roles={['company']} />}>
        <Route path="/company-profile" element={<CompanyProfile />} />
      </Route>
      <Route element={<RequireRole roles={['admin', 'company']} />}>
        <Route path="/jobs/new" element={<JobEditor key={location.pathname + location.search} />} />
        <Route path="/jobs/:id/edit" element={<JobEditor key={location.pathname} />} />
        <Route path="/visits" element={<VisitsPage />} />
        <Route path="/visits/:id" element={<VisitDetail key={location.pathname} />} />
      </Route>
      <Route element={<RequireRole roles={['admin']} />}>
        <Route path="/jobs/:id/eligible" element={<EligibilityPage />} />
        <Route path="/students" element={<StudentsPage />} />
        <Route path="/students/:id" element={<StudentProfile admin key={location.pathname} />} />
        <Route path="/companies" element={<CompaniesPage />} />
        <Route path="/companies/:id" element={<CompanyProfile admin key={location.pathname} />} />
        <Route path="/visits/new" element={<VisitNew />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="/email-events" element={<EmailEventsPage />} />
      </Route>
    </Route>
    <Route path="*" element={<main className="not-found"><h1>Page not found</h1><Link to="/" className="btn btn-primary">Return home</Link></main>} />
  </Routes>
}

const root = createRoot(document.getElementById('root')!)
import.meta.hot?.dispose(() => root.unmount())
root.render(
  <StrictMode><BrowserRouter><AuthProvider><FeedbackProvider><PageErrorBoundary><App /></PageErrorBoundary></FeedbackProvider></AuthProvider></BrowserRouter></StrictMode>
)

