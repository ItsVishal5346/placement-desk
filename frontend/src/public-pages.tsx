import { useState } from 'react'
import { ArrowRight, Layers, CheckCircle2, BriefcaseBusiness, Building2, CalendarDays, ClipboardCheck, FileCheck2, GraduationCap, LockKeyhole, SearchCheck, ShieldCheck, Users } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api } from './api'
import { useAuth } from './auth-context'
import { Alert, Brand, FieldsForm, Loading } from './ui'
import type { Field } from './ui'

const roles = [
  { title: 'Students', icon: GraduationCap, tone: 'violet', text: 'Build your profile, discover openings you qualify for, and keep your applications and interview dates in view.', url: '/register/student', action: 'Student registration' },
  { title: 'Placement teams', icon: ShieldCheck, tone: 'mint', text: 'Review registrations and job requirements, coordinate campus drives, and keep a clear record of placement outcomes.', url: '/login', action: 'Placement officer sign in' },
  { title: 'Recruiters', icon: Building2, tone: 'blue', text: 'Post opportunities, shortlist eligible applicants, and schedule interview rounds from one workspace.', url: '/register/company', action: 'Recruiter registration' },
]
const workflow = [
  { icon: ClipboardCheck, title: 'Register and review', text: 'Students and companies register. The placement cell reviews access and job requirements.' },
  { icon: SearchCheck, title: 'Publish and apply', text: 'Published openings show eligibility requirements, deadlines, and application status.' },
  { icon: CalendarDays, title: 'Shortlist and interview', text: 'Recruiters shortlist applicants, schedule rounds and share results with students.' },
  { icon: FileCheck2, title: 'Record the outcome', text: 'Placement officers record selections and maintain the campus placement history.' },
]

function PublicNav() {
  const { user } = useAuth()
  return <header className="public-header"><div className="public-wrap public-nav">
    <Brand />
    <nav aria-label="Public navigation" className="public-links">
      <Link to="/about">About</Link><a href="/#workflow">How it works</a>
    </nav>
    <Link to={user ? '/dashboard' : '/login'} className="btn btn-primary">{user ? 'Open workspace' : 'Sign in'}</Link>
  </div></header>
}

function PublicFooter() {
  return <footer className="public-footer"><div className="public-wrap">
    <Brand /><nav aria-label="Footer navigation"><Link to="/about">About</Link><Link to="/login">Sign in</Link>
      <Link to="/register/student">Student registration</Link><Link to="/register/company">Recruiter registration</Link></nav>
  </div></footer>
}

function RoleCards() {
  return <div className="card-grid">{roles.map(({ title, icon: Icon, tone, text, url, action }) =>
    <article className="role-card" key={title}><span className={'metric-icon ' + tone}><Icon size={22} aria-hidden /></span>
      <h3>{title}</h3><p>{text}</p><Link className="text-link" to={url}>{action}</Link>
    </article>)}</div>
}

const examples = [
  { role: 'Student', status: 'Eligible', description: 'Your verified CGPA of 8.4 meets the 7.0 minimum. You have no active backlogs.',
    rows: [['Application deadline', '14 March, 5 pm'], ['Campus drive', '18 March · Hall B']] },
  { role: 'Recruiter', status: 'Review in progress', description: 'Six applications need review before the campus drive on 18 March.',
    rows: [['Applications received', '24 candidates'], ['Shortlisted', '8 candidates']] },
  { role: 'Placement officer', status: 'Drive scheduled', description: 'Hall B is booked for 18 March. Share the interview schedule with shortlisted students.',
    rows: [['Opening', 'Published'], ['Interview slots', '8 reserved']] },
]

export function RolePreview() {
  const [active, setActive] = useState(0)
  const example = examples[active]
  return <section id="preview" aria-label="Campus opening preview">
    <div role="tablist" aria-label="View opening as">
      {examples.map(({role}, index) => <button key={role} role="tab" id={'role-' + index}
        aria-selected={index === active} aria-controls="opening" tabIndex={index === active ? 0 : -1}
        onClick={() => setActive(index)} onKeyDown={event => {
          const n = examples.length
          const keys: Record<string, number> = { ArrowLeft: (index + n - 1) % n, ArrowRight: (index + 1) % n, Home: 0, End: n - 1 }
          const next = keys[event.key]
          if (next === undefined) return
          event.preventDefault()
          setActive(next)
          document.getElementById('role-' + next)?.focus()
        }}>{role}</button>)}
    </div>
    <div role="tabpanel" tabIndex={0} id="opening" aria-labelledby={'role-' + active}>
      <div className="opening-title"><Layers size={44} aria-hidden /><div><h2>Graduate Data Analyst</h2>Orbit Labs · Pune</div></div>
      <div className="opening-terms">Full-time <span>₹8 LPA</span> Class of 2027</div>
      <dl>{example.rows.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="opening-status"><strong><CheckCircle2 size={17} aria-hidden />{example.status}</strong><p>{example.description}</p></div>
    </div>
    <small>Interactive preview with fictional data</small>
  </section>
}

export function Landing() {
  return <div className="public-page"><PublicNav /><main>
    <section className="public-wrap public-hero">
      <div className="public-hero-copy">
        <h1>Campus hiring,<br /><em>from job to offer.</em></h1>
        <p>Students find eligible jobs, recruiters shortlist candidates, and placement officers coordinate interviews and offers.</p>
        <button className="btn btn-primary" onClick={() => {
          const tab = document.querySelector<HTMLElement>('#preview [aria-selected="true"]')
          tab?.focus({ preventScroll: true })
          document.getElementById('preview')?.scrollIntoView({ block: 'center' })
        }}>Explore the preview <ArrowRight size={18} aria-hidden /></button>
        <div className="registration-links" id="workspaces">
          <Link to="/register/student"><GraduationCap size={20} aria-hidden />Student registration<ArrowRight size={16} aria-hidden /></Link>
          <Link to="/register/company"><Building2 size={20} aria-hidden />Recruiter registration<ArrowRight size={16} aria-hidden /></Link>
        </div>
      </div>
      <RolePreview />
    </section>
    <section className="public-workflow" id="workflow"><div className="public-wrap">
      <div className="landing-intro"><h2>How campus hiring works</h2></div>
      <ol className="workflow-list">{workflow.map(({ icon: Icon, title, text }) => <li key={title}>
        <span className="metric-icon"><Icon size={22} aria-hidden /></span><h3>{title}</h3><p>{text}</p>
      </li>)}</ol>
    </div></section>
  </main><PublicFooter /></div>
}

export function About() {
  return <div className="public-page"><PublicNav /><main className="public-wrap about-page">
    <div className="about-intro"><span className="metric-icon"><BriefcaseBusiness size={27} aria-hidden /></span>
      <h1>About the placement cell</h1>
      <p>The placement cell coordinates campus hiring, from student registration and recruiter review through interviews, offers, and joining records.</p>
      <a href="/#workflow" className="btn btn-secondary">View the placement workflow</a>
    </div>
    <RoleCards />
  </main><PublicFooter /></div>
}

const email: Field = { key: 'email', label: 'Email address', type: 'email', required: true, wide: true,
  placeholder: 'you@example.com', autoComplete: 'email' }
const password: Field = { key: 'password', label: 'Password', type: 'password', required: true, wide: true, autoComplete: 'current-password' }
const newPassword = { ...password, autoComplete: 'new-password', minLength: 12, maxLength: 128, help: 'Use at least 12 characters.' }
const developmentDemo = (import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO === 'true') && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const demoAccounts = [
  { label: 'Placement officer', email: 'admin' }, { label: 'Student', email: 'student1' }, { label: 'Recruiter', email: 'company' },
]

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'forgot' | 'reset' }) {
  const { user, checking, login, sessionExpired } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { role } = useParams()
  const [result, setResult] = useState('')
  const [demoEmail, setDemoEmail] = useState('')
  const [resetToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token'))
  const previous = location.state?.from
  const destination = typeof previous === 'string' && previous.startsWith('/') && !previous.startsWith('//') ? previous : '/dashboard'
  if (mode === 'register' && role !== 'student' && role !== 'company') return <Navigate to="/" replace />
  if (checking && mode !== 'reset') return <div className="session-state"><Loading /></div>
  if (user && mode !== 'reset') return <Navigate to={destination} replace />
  const titles = {
    login: 'Sign in',
    register: role === 'company' ? 'Register as a recruiter' : 'Register as a student',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
  }
  const form = {
    login: [email, password],
    register: [{ key: 'name', label: 'Full name', required: true, wide: true, minLength: 2, maxLength: 120, autoComplete: 'name' },
      role === 'company' ? { key: 'company_name', label: 'Company name', required: true, wide: true, maxLength: 160, autoComplete: 'organization' }
        : { key: 'student_code', label: 'College student ID', required: true, wide: true, maxLength: 40 }, email, newPassword],
    forgot: [email], reset: [newPassword],
  }
  const description = {
    login: 'Use the email address registered with your placement cell.',
    register: 'The placement cell will review your registration after you submit it.',
    forgot: 'Enter your account email to request a secure reset link.',
    reset: 'Sign in with your new password once you save it.',
  }
  return <div className="auth-page">
    <aside className="auth-side"><Brand dark /><div className="auth-side-copy">
      <span className="auth-side-icon"><Users size={28} aria-hidden /></span>
      <h2>Your campus<br />hiring workspace.</h2><p>Manage opportunities, applications, and interviews with your placement cell.</p>
    </div></aside>
    <main className="auth-main"><div className="auth-box"><div className="mobile-brand"><Brand /></div>
      <div className="auth-heading"><span className="metric-icon"><LockKeyhole size={22} aria-hidden /></span>
        <h1>{titles[mode]}</h1><p>{description[mode]}</p></div>
      {mode === 'login' && sessionExpired && <Alert tone="info">Your session ended. Sign in to continue.</Alert>}
      {result ? <><Alert success>{result}</Alert><Link className="btn btn-primary" to="/login">Go to sign in</Link></>
        : mode === 'reset' && !resetToken ? <Alert>Open the password link from your email or invitation.
          <Link className="text-link" to="/forgot-password">Request a new link</Link></Alert>
          : <FieldsForm fields={form[mode]} key={mode === 'login' ? demoEmail : mode} initial={mode === 'login' ? { email: demoEmail } : undefined}
            submit={{ login: 'Sign in', register: 'Submit registration', forgot: 'Request reset link', reset: 'Save password' }[mode]}
            save={async values => {
              if (mode === 'login') {
                await login(String(values.email), String(values.password))
                navigate(destination, { replace: true })
              } else if (mode === 'register') {
                await api.post('/auth/register/' + role, values)
                setResult('Registration submitted. Sign in to check your approval status.')
              } else if (mode === 'forgot') {
                const response = await api.post('/auth/forgot', values)
                setResult(response.data.message)
              } else {
                await api.post('/auth/reset', { ...values, token: resetToken })
                window.history.replaceState(null, '', window.location.pathname)
                setResult('Password saved. Sign in to continue.')
              }
            }} />}
      {mode === 'login' && <><div className="auth-links"><Link to="/forgot-password">Forgot password?</Link>
        <Link to="/register/student">Student registration</Link><Link to="/register/company">Recruiter registration</Link></div>
        {developmentDemo && <div className="demo-box"><strong>Choose a demo account</strong>
          <div className="actions">{demoAccounts.map(account => <button key={account.email} type="button" className="btn btn-secondary"
            onClick={() => setDemoEmail(account.email + '@placementdesk.example.com')}>{account.label}</button>)}</div>
          <small>Password <code>PlacementDemo2026!</code> · Publish a job as an officer, apply as a student, then review the application as a recruiter.</small>
        </div>}</>}
      {mode !== 'login' && !result && <div className="auth-links"><Link to="/login">Back to sign in</Link></div>}
    </div></main>
  </div>
}

