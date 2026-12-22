import { Pipeline } from './pipeline'
import {
  Bell, BriefcaseBusiness, Building2, ChevronRight, CalendarDays, CheckCircle2, ClipboardList,
  Clock3, FileCheck2, FileUp, MapPin, GraduationCap, ListChecks, Plus, UserRoundCheck, UserRoundPlus, Users, XCircle,
} from 'lucide-react'
import { Outcomes } from './campus'
import type { LucideIcon } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { displayDate, humanize, useResource } from './api'
import { useAuth } from './auth-context'
import type { Application, ChartDatum, Company, Dashboard, Interview, Job, Notice, Placement, Role, Student } from './types'
import { Alert, Badge, DataTable, Empty, Resource, Section, SecureImage } from './ui'

type Metric = [key: string, label: string, icon: LucideIcon, tone: string, destination?: string]
const officerMetrics: Metric[] = [
  ['students', 'Total students', GraduationCap, 'violet', '/students'],
  ['companies', 'Total companies', Building2, 'blue', '/companies'],
  ['job_openings', 'Total job openings', BriefcaseBusiness, 'mint', '/jobs'],
  ['applications', 'Total applications', ClipboardList, 'orange', '/applications'],
]
const pipelineMetrics: Metric[] = [
  ['students_in_process', 'Students in process', Clock3, 'blue'],
  ['shortlisted', 'Shortlisted students', ListChecks, 'violet', '/applications?status=shortlisted'],
  ['placed_students', 'Placed students', UserRoundCheck, 'mint', '/placements'],
  ['rejected', 'Rejected applications', XCircle, 'orange', '/applications?status=rejected'],
  ['upcoming_interviews', 'Upcoming interviews', CalendarDays, 'blue', '/interviews?upcoming=true'],
  ['jobs_today', 'Published today', BriefcaseBusiness, 'violet'],
  ['registrations_today', 'Registrations today', UserRoundPlus, 'mint'],
]
const studentMetrics: Metric[] = [
  ['available_jobs', 'Available openings', BriefcaseBusiness, 'blue', '/jobs'],
  ['eligible_jobs', 'Eligible openings', CheckCircle2, 'mint', '/jobs?eligible_only=true'],
  ['applications', 'Applied jobs', ClipboardList, 'violet', '/applications'],
  ['shortlisted', 'Shortlisted', ListChecks, 'orange', '/applications?status=shortlisted'],
  ['selected', 'Selected', FileCheck2, 'mint', '/applications?status=selected'],
  ['rejected', 'Rejected', XCircle, 'orange', '/applications?status=rejected'],
]
type Task = [key: string, title: string, icon: LucideIcon, to: string, detail?: string]
const officerTasks: Task[] = [
  ['pending_students', 'Pending student registrations', GraduationCap, '/students?approval=pending'],
  ['pending_companies', 'Pending company registrations', Building2, '/companies?approval=pending'],
  ['pending_jobs', 'Jobs awaiting review', ClipboardList, '/jobs?status=pending'],
  ['publishable', 'Jobs ready to publish', BriefcaseBusiness, '/jobs?status=approved&publishable=true'],
  ['awaiting_results', 'Interviews awaiting results', Clock3, '/interviews?awaiting_result_only=true'],
]
const recruiterTasks: Task[] = [
  ['review', 'Applications to review', Users, '/applications?queue=review', 'New and under review'],
  ['schedule', 'Ready to schedule', CalendarDays, '/applications?queue=schedule', 'Shortlisted and contacted by HR'],
  ['upcoming_interviews', 'Upcoming interviews', Clock3, '/interviews?upcoming=true', 'Scheduled and rescheduled rounds'],
]
const chartColors = ['var(--primary)', '#9878B3', 'var(--ink)', '#A25982', 'var(--primary-dark)', '#736381', '#74395E', '#8461A5']

function Metrics({ metrics, entries, compact = false }: { metrics: Dashboard['metrics']; entries: Metric[]; compact?: boolean }) {
  return <section className={'metrics-grid' + (compact ? ' metrics-compact' : '')} aria-label={compact ? 'Placement pipeline metrics' : 'Key metrics'}>
    {entries.map(([key, label, Icon, tone, to]) => {
      const content = <><span className={'metric-icon ' + tone}><Icon size={compact ? 17 : 20} aria-hidden /></span>
        <div className="metric-value"><span>{label}</span><strong>{metrics[key]?.toLocaleString('en-IN') ?? '—'}</strong></div></>
      return to ? <Link className="metric metric-link" key={key} to={to}>{content}</Link> : <article className="metric" key={key}>{content}</article>
    })}
  </section>
}

function Trend({ data }: { data: ChartDatum[] }) {
  return <Section title="Monthly placement trend" description="Selections in the last six calendar months">
    <div className="chart" role="img" aria-label={data.map(item => item.name + ': ' + item.value).join(', ')}>
      <ResponsiveContainer width="100%" height={218} minWidth={0}><AreaChart data={data} margin={{ top: 12, right: 16, left: -20, bottom: 0 }}>
        <defs><linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.025} /></linearGradient></defs>
        <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="var(--line)" />
        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 13, fill: 'var(--muted)' }} tickMargin={10} />
        <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 13, fill: 'var(--muted)' }} />
        <Tooltip /><Area name="Placements" type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2.5}
          dot={{ r: 3, fill: 'var(--primary)' }} activeDot={{ r: 5 }} fill="url(#trend-fill)" isAnimationActive={false} />
      </AreaChart></ResponsiveContainer>
    </div>
  </Section>
}

function Stages({ data }: { data: ChartDatum[] }) {
  const labels = data.map(item => ({ ...item, name: humanize(item.name) }))
  const total = data.reduce((acc, item) => acc + item.value, 0)
  return <Section title="Application distribution" description="Current stages across all applications">
    {data.length ? <div className="stage-chart"><div className="pie-chart" aria-hidden="true">
      <ResponsiveContainer width="100%" height={168}><PieChart><Pie data={labels} dataKey="value" nameKey="name" isAnimationActive={false}
        innerRadius={51} outerRadius={72} paddingAngle={3} startAngle={90} endAngle={-270}>
        {labels.map((item, index) => <Cell key={item.name} fill={chartColors[index % chartColors.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
      <div className="pie-total"><strong>{total}</strong><span>Applications</span></div>
    </div><ul className="chart-legend">{labels.map((item, index) => <li key={item.name}>
      <span style={{ background: chartColors[index % chartColors.length] }} /><span>{item.name}</span><strong>{item.value}</strong></li>)}</ul></div>
      : <Empty title="No applications yet" />}
  </Section>
}

function Breakdown({ title, data }: { title: string; data: ChartDatum[] }) {
  const maximum = Math.max(1, ...data.map(item => item.value))
  return <Section title={title}>{data.length ? <ul className="breakdown">
    {data.map(item => <li key={item.name}><div><span>{item.name}</span><strong>{item.value}</strong></div>
      <progress aria-label={item.name} value={item.value} max={maximum} /></li>)}
  </ul> : <Empty title="No placements recorded" />}</Section>
}

function ActionQueue({ data, recruiter = false }: { data: Dashboard; recruiter?: boolean }) {
  const tasks = recruiter ? recruiterTasks : officerTasks
  return <Section title={recruiter ? 'Hiring tasks' : 'Action queue'}>
    <div className="task-list">{tasks.map(([key, title, Icon, to, detail]) =>
      <Link key={key} to={to} className="task-row">
        <Icon size={19} aria-hidden /><div>{title}{detail && <small>{detail}</small>}</div>
        <strong className={data.metrics[key] === 0 ? 'zero' : ''}>{data.metrics[key].toLocaleString('en-IN')}</strong>
        <ChevronRight size={16} aria-hidden />
      </Link>)}</div>
  </Section>
}

function RecentApplications({ applications, role }: { applications: Application[]; role: Role }) {
  const student = role === 'student'
  return <Section title={student ? 'My applications' : 'Recent applications'} action={<Link className="text-link" to="/applications">All applications</Link>}>
    <DataTable rows={applications} columns={[
      { title: student ? 'Company' : 'Candidate', cell: item => <Link className="table-link" to={'/applications/' + item.id}>{student ? item.company_name : item.student_name}</Link> },
      { title: 'Position', cell: item => <>{item.position}{role === 'admin' && <small className="subline">{item.company_name}</small>}</> },
      { title: 'Status', cell: item => <Badge value={item.status} /> }, { title: 'Submitted', cell: item => displayDate(item.created_at) },
    ]} empty="No applications yet" />
  </Section>
}

function Upcoming({ interviews, role }: { interviews: Interview[]; role: Role }) {
  const student = role === 'student'
  return <Section title={student ? 'Next interview' : 'Upcoming interviews'} action={<Link to="/interviews?upcoming=true" className="text-link">Full schedule</Link>}>
    {interviews.length ? <div className="agenda">{interviews.slice(0, student ? 1 : 3).map(item => {
      const date = new Date(item.scheduled_at)
      return <Link key={item.id} to={'/applications/' + item.application_id} className="agenda-row">
        <time dateTime={item.scheduled_at}><span>{date.toLocaleString('en-IN', { month: 'short' })}</span>{date.getDate()}</time>
        <div><strong>{student ? item.company_name : item.student_name}</strong>
          <p>{item.round_name} · {date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>
          <small>{item.position}{role === 'admin' && ' · ' + item.company_name}</small>
          {student && <p className="venue"><MapPin size={15} aria-hidden />{item.location}</p>}</div>
        <ChevronRight size={16} aria-hidden /></Link>
    })}</div> : <Empty title="No upcoming interviews" detail={student ? 'Scheduled rounds will appear here.' : undefined} />}
  </Section>
}

function Deadlines({ jobs }: { jobs: Job[] }) {
  return <Section title="Eligible jobs by deadline" action={<Link to="/jobs?eligible_only=true" className="text-link">All eligible jobs</Link>}>
    {jobs.length ? <div className="mini-list">{jobs.map(job => <div key={job.id} className="mini-row">
      <div><Link className="table-link" to={'/jobs/' + job.id}>{job.position}</Link><small>{job.company_name}</small></div>
      <time dateTime={job.deadline}>Apply by {displayDate(job.deadline)}<br />
        {new Date(job.deadline).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</time>
    </div>)}</div> : <Empty title="No new eligible jobs" detail="Openings you qualify for and haven’t applied to will appear here." />}
  </Section>
}

function Notices({ notices }: { notices: Notice[] }) {
  return <Section title="Recent notifications" action={<Link to="/notifications" className="text-link">View inbox</Link>}>
    {notices.length ? <div className="mini-list">{notices.map(item => <div className="mini-row" key={item.id}>
      <span className="metric-icon violet"><Bell size={17} aria-hidden /></span><div><Link to="/notifications" className="table-link">{item.title}</Link>
        <small>{item.body}</small></div><time dateTime={item.created_at}>{displayDate(item.created_at)}</time></div>)}</div>
      : <Empty title="You're all caught up" />}
  </Section>
}

function Registrations({ records, company = false }: { records: NonNullable<Dashboard['students']>; company?: boolean }) {
  const directory = company ? '/companies' : '/students'
  const label = company ? 'Company' : 'Student'
  return <Section title={'Recent ' + label.toLowerCase() + ' registrations'}
    action={<Link className="text-link" to={directory}>View directory</Link>}>
    <DataTable rows={records} columns={[
      { title: label, cell: item => <Link className="table-link" to={directory + '/' + item.id}>{item.name}</Link> },
      { title: 'Approval', cell: item => <Badge value={item.approval} /> },
      { title: 'Registered', cell: item => displayDate(item.created_at) },
    ]} />
  </Section>
}

function HiringHistory({ records }: { records: Placement[] }) {
  return <Section title="Hiring history" action={<Link className="text-link" to="/placements">View history</Link>}>
    <DataTable rows={records} columns={[
      { title: 'Candidate', cell: row => <Link className="table-link" to={'/applications/' + row.application_id}>{row.student_name}</Link> },
      { title: 'Position', cell: row => row.position },
      { title: 'Selected', cell: row => displayDate(row.selection_date) },
      { title: 'Offer status', cell: row => <Badge value={row.status} /> },
    ]} empty="No hires recorded" />
  </Section>
}

function OfficerDashboard({ data }: { data: Dashboard }) {
  return <>
    <div className="officer-operations">
      <div className="dashboard-two priorities"><ActionQueue data={data} /><Upcoming interviews={data.interviews} role="admin" /></div>
      <RecentApplications applications={data.applications || []} role="admin" />
    </div>
    <div className="dashboard-two"><Registrations records={data.students || []} /><Registrations records={data.company_registrations || []} company /></div>
    <Outcomes />
    <Metrics metrics={data.metrics} entries={officerMetrics} />
    <div className="dashboard-two chart-row"><Trend data={data.trend || []} /><Stages data={data.stages || []} /></div>
    <Metrics metrics={data.metrics} entries={pipelineMetrics} compact />
    <div className="dashboard-two"><Breakdown title="Placements by department" data={data.department_placements || []} />
      <Breakdown title="Hiring by company" data={data.company_placements || []} /></div>
    <div className="dashboard-two">
      <Section title="Recently published jobs" action={<Link className="text-link" to="/jobs?status=published">Published jobs</Link>}>
        {data.jobs?.length ? <div className="mini-list">{data.jobs.map(job => <div key={job.id} className="mini-row">
          <div><Link className="table-link" to={'/jobs/' + job.id}>{job.position}</Link><small>{job.company_name} · {displayDate(job.published_at)}</small></div>
          <Badge value={job.status} />
        </div>)}</div> : <Empty title="No published jobs yet" />}
      </Section>
      <Section title="Recent placement activity" action={<Link className="text-link" to="/audit">View audit log</Link>}>
        <DataTable rows={data.activity || []} columns={[
          { title: 'Action', cell: item => humanize(item.action) }, { title: 'Record', cell: item => humanize(item.entity) },
          { title: 'Time', cell: item => displayDate(item.created_at, true) },
        ]} />
      </Section>
    </div>
  </>
}

function StudentDashboard({ data, profile }: { data: Dashboard; profile: Student }) {
  const missing = profile.required_missing
  const hasResume = profile.files.some(file => file.kind === 'resume')
  const target = missing.length && !missing.some(field => ['Phone', 'City'].includes(field)) ? '/profile?tab=academics' : '/profile'
  return <>
    {!!data.placements?.length && <Alert tone="info">{data.placements.length} {data.placements.length === 1 ? 'offer needs' : 'offers need'} your decision. <Link className="text-link" to="/placements?status=offered">Review offers</Link></Alert>}
    {profile.academic_verified === false && <Alert tone="info">Academic verification pending. <Link className="text-link" to="/profile?tab=academics">Review details</Link></Alert>}
    <div className="dashboard-two priorities"><Deadlines jobs={data.recommended || []} /><Upcoming interviews={data.interviews} role="student" /></div>
    <div className="dashboard-two">
      <Section title="Profile completion" action={<Link to={target} className="text-link">{missing.length ? 'Finish required details' : 'Edit profile'}</Link>}>
        <div className="completion"><strong>{profile.completion}%</strong><progress aria-label="Profile completion" value={profile.completion} max={100} />
          <p>{missing.length ? 'Still needed · ' + missing.join(', ') : 'All required details are complete.'}</p>
          <Link className="text-link" to="/profile?tab=files"><FileUp size={16} aria-hidden />{hasResume ? 'Manage resume' : 'Upload resume'}</Link>
        </div>
      </Section>
      <Notices notices={data.notifications || []} />
    </div>
    <RecentApplications applications={data.applications || []} role="student" />
    <Metrics metrics={data.metrics} entries={studentMetrics} />
  </>
}

function RecruiterDashboard({ data, company }: { data: Dashboard; company: Company }) {
  const logo = company.files.find(file => file.kind === 'company_logo')
  return <>
    <div className="dashboard-two priorities"><ActionQueue data={data} recruiter /><Upcoming interviews={data.interviews} role="company" /></div>
    <Section title="Applicant pipeline"><Pipeline data={data} /></Section>
    <RecentApplications applications={data.applications || []} role="company" />
    <div className="dashboard-two">
      <Section title="Company profile" action={<Link to="/company-profile" className="text-link">Manage profile</Link>}>
        <div className="company-summary"><div className="profile-portrait">{logo ? <SecureImage file={logo} /> : <Building2 size={26} aria-hidden />}</div>
          <div><strong>{company.name}</strong><p>{[company.domain, company.location].filter(Boolean).join(' · ')}</p><Badge value={company.approval} /></div></div>
      </Section>
      <Notices notices={data.notifications || []} />
    </div>
    <Metrics metrics={data.metrics} entries={[
      ['job_openings', 'Job openings', BriefcaseBusiness, 'violet', '/jobs'],
      ['active_jobs', 'Active openings', CheckCircle2, 'mint', '/jobs?status=published&active_only=true'],
      ['applications', 'Applications', Users, 'blue', '/applications'],
      ['selected', 'Selected candidates', FileCheck2, 'mint', '/placements'],
    ]} />
    <HiringHistory records={data.placements || []} />
  </>
}

export function DashboardPage() {
  const { user } = useAuth()
  const result = useResource<Dashboard>('/dashboard')
  if (!user) return null
  const role = user.role
  const date = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return <div className="stack dashboard">
    <div className="desk-heading"><div><p>{date}</p>
      <h1>{{ admin: 'Placement dashboard', student: 'My placement plan', company: 'Recruitment desk' }[role]}</h1></div>
      {role === 'student' ? <Link className="btn btn-primary" to="/jobs"><BriefcaseBusiness size={17} aria-hidden />Explore jobs</Link>
        : (role === 'admin' || user.approval === 'approved') && <Link className="btn btn-primary" to="/jobs/new"><Plus size={17} aria-hidden />New requirement</Link>}
    </div>
    <Resource result={result}>{data => {
      if (role === 'admin') return <OfficerDashboard data={data} />
      const student = role === 'student' ? data.profile as Student : null
      const company = data.profile as Company
      const approval = student ? student.user.approval : company.approval
      return <>
        {approval !== 'approved' && <Alert tone="info">Registration {approval}. The placement cell must approve your account to participate.</Alert>}
        {student ? <StudentDashboard data={data} profile={student} /> : approval === 'approved'
          ? <RecruiterDashboard data={data} company={company} />
          : <Link className="text-link" to="/company-profile">Manage company profile</Link>}
      </>
    }}</Resource>
  </div>
}

