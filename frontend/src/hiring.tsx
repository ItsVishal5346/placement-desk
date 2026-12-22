import { Pipeline } from './pipeline'
import type { Dashboard } from './types'
import { useState } from 'react'
import { CalendarDays, FileText, Plus, SlidersHorizontal } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, ctc, displayDate, localDateTime, useListing, useResource } from './api'
import { useAuth } from './auth-context'
import { useToast } from './feedback'
import type { Application, ApplicationDetail, Interview, Page, Placement, Values } from './types'
import { Alert, appStages, Badge, Confirm, DataTable, Dialog, Empty, FieldsForm, FileLink, Heading, interviewStates,
  ListControls, Pager, placementStates, Resource, Section, SelectFilter, terminal } from './ui'
import type { Field } from './ui'

const interviewFields: Field[] = [
  { key: 'round_name', label: 'Interview round', required: true, maxLength: 100 },
  { key: 'scheduled_at', label: 'Date and time (local)', type: 'datetime-local', required: true },
  { key: 'interview_type', label: 'Interview type', type: 'select', options: ['On-site', 'Online', 'Phone'], required: true },
  { key: 'location', label: 'Location or meeting link', required: true, wide: true, maxLength: 500 },
  { key: 'feedback', label: 'Internal feedback', type: 'textarea', wide: true },
  { key: 'hr_comments', label: 'Internal HR comments', type: 'textarea', wide: true },
  { key: 'result', label: 'Result visible to student', type: 'textarea', wide: true },
]

function setParam(params: URLSearchParams, key: string, value: string) {
  const next = new URLSearchParams(params)
  if (value) next.set(key, value)
  else next.delete(key)
  return next
}

export function ApplicationsPage() {
  const { user } = useAuth()
  const student = user?.role === 'student'
  const [params, setParams] = useSearchParams()
  const status = params.get('status') || ''
  const queue = student ? '' : params.get('queue') || ''
  const companyWide = user?.role === 'company' && !params.has('job_id') && !params.has('company_id')
  const dashboard = useResource<Dashboard>(companyWide ? '/dashboard' : null)
  const queues = [{ value: 'review', label: 'Needs review' }, { value: 'schedule', label: 'Ready to schedule' }]
  const list = useListing<Application>('/applications', {
    status, queue, job_id: params.get('job_id') || '', company_id: params.get('company_id') || '',
  })
  return <div className="stack"><Heading title={student ? 'My applications' : 'Applications'}
    description={student ? 'Follow the progress of your campus job applications.' : 'Review applicants, track shortlisting, and update hiring stages.'} />
    <Section title="Application records">
      {companyWide && !list.query && <Resource result={dashboard}>{data => <Pipeline data={data} active={queue || status} />}</Resource>}
      <ListControls list={list} placeholder={student ? 'Search by job position' : 'Search by candidate or job'}>
      <SelectFilter title="Stages" value={queue || status} options={student ? appStages : [...queues, ...appStages]} update={value => {
        const next = setParam(params, 'queue', '')
        next.delete('status')
        setParams(setParam(next, queues.some(item => item.value === value) ? 'queue' : 'status', value))
      }} />
    </ListControls><Resource result={list}>{data => <DataTable rows={data.items} columns={[
      ...(!student ? [{ title: 'Candidate', cell: (item: Application) => <Link className="table-link" to={'/applications/' + item.id}>
        {item.student_name}<small className="subline">{item.student_code}</small></Link> }] : []),
      { title: 'Position', cell: item => <Link className="table-link" to={'/applications/' + item.id}>{item.position}</Link> },
      { title: 'Company', cell: item => item.company_name }, { title: 'Status', cell: item => <Badge value={item.status} /> },
      { title: 'Submitted', cell: item => displayDate(item.created_at, true) },
    ]} empty="No applications match these filters" />}</Resource><Pager list={list} /></Section>
  </div>
}

function MeetingLocation({ item }: { item: Interview }) {
  try {
    const url = new URL(item.location)
    if (item.interview_type === 'Online' && (url.protocol === 'https:' || url.protocol === 'http:')) {
      return <a href={url.href} target="_blank" rel="noreferrer" className="text-link">Open meeting link</a>
    }
  } catch { /* A physical address and phone number are shown as text. */ }
  return <span>{item.location}</span>
}

export function ApplicationPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const result = useResource<ApplicationDetail>('/applications/' + id)
  const nextRound = useResource<Page<Interview>>('/interviews?upcoming=true&application_id=' + id)
  const interviews = useResource<Page<Interview>>('/interviews?application_id=' + id)
  const [action, setAction] = useState('')
  const toast = useToast()
  const student = user?.role === 'student'
  return <Resource result={result}>{application => {
    const active = !terminal.includes(application.status)
    const stages = appStages.filter((stage, index) => index > appStages.indexOf(application.status)
      && stage !== 'withdrawn' && stage !== 'interview_scheduled' && (stage !== 'selected' || user?.role === 'admin'))
    const applicant = application.applicant
    const refresh = (notice: string) => { setAction(''); toast(notice); result.reload(); interviews.reload(); nextRound.reload() }
    return <div className="stack"><Heading title={student ? application.position : application.student_name}
      description={student ? application.company_name : application.position + ' · ' + application.company_name}
      back={['/applications', 'Applications']} action={<>
        {application.status === 'selected' && <Link className="btn btn-primary" to="/placements">View placement</Link>}
        {student && active && <button className="btn btn-secondary danger-text" onClick={() => setAction('withdraw')}>Withdraw application</button>}
        {!student && active && <><button className="btn btn-secondary" onClick={() => setAction('schedule')}><CalendarDays size={17} /> Schedule interview</button>
          <button className="btn btn-primary" onClick={() => setAction('stage')}>Update stage</button></>}
      </>} />
      {active && <Resource result={nextRound}>{({items: [next]}) => next ? <Alert tone="info">
        <strong>Next interview · {next.round_name}</strong> · {displayDate(next.scheduled_at, true)} · <MeetingLocation item={next} />
      </Alert> : null}</Resource>}
      <div className="detail-grid">
        <Section title="Application details" action={<Badge value={application.status} />}>
          <dl className="facts panel-body"><div><dt>Position</dt><dd><Link className="table-link" to={'/jobs/' + application.job_id}>{application.position}</Link></dd></div><div><dt>Company</dt><dd>{application.company_name}</dd></div>
            <div><dt>Submitted</dt><dd>{displayDate(application.created_at, true)}</dd></div>
            {!student && <div><dt>Candidate ID</dt><dd>{application.student_code}</dd></div>}</dl>
        </Section>
        {applicant && <Section title="Applicant information"><div className="panel-body">
          <dl className="facts"><div><dt>Qualification</dt><dd>{String(applicant.academic.qualification || applicant.academic.degree || '—')}</dd></div>
            <div><dt>CGPA</dt><dd>{applicant.academic.cgpa ?? '—'}</dd></div><div><dt>Graduation</dt><dd>{applicant.academic.passout_year || '—'}</dd></div>
            <div><dt>City</dt><dd>{applicant.city || '—'}</dd></div><div><dt>Skills</dt><dd>{applicant.skills.join(', ') || '—'}</dd></div>
            <div><dt>Experience</dt><dd>{applicant.experience || (applicant.experience_months != null ? applicant.experience_months + ' months' : '—')}</dd></div></dl>
          {applicant.resume && application.status !== 'withdrawn' ? <FileLink file={applicant.resume} />
            : <p className="muted"><FileText size={15} /> No resume available</p>}
        </div></Section>}
      </div>
      <Section title="Application history"><ol className="timeline">{application.history.map(item => <li key={item.id}>
        <span className="timeline-dot" /><div><Badge value={item.status} />{item.comment && <p>{item.comment}</p>}</div>
        <time>{displayDate(item.created_at, true)}</time></li>)}</ol></Section>
      <Section title="Interview rounds" action={<Link className="text-link" to={'/interviews?application_id=' + id}>View interview records</Link>}>
        <Resource result={interviews}>{data => <DataTable rows={data.items} columns={[
          { title: 'Round', cell: item => item.round_name }, { title: 'Scheduled', cell: item => displayDate(item.scheduled_at, true) },
          { title: 'Location', cell: item => <MeetingLocation item={item} /> }, { title: 'Status', cell: item => <Badge value={item.status} /> },
        ]} empty="No rounds recorded" />}</Resource>
      </Section>
      {!student && <Section title="Recruiter notes" description="Visible to the placement team and authorised recruiters."
        action={<button className="btn btn-secondary" onClick={() => setAction('note')}><Plus size={16} /> Add note</button>}>
        {application.notes?.length ? <div className="mini-list">{application.notes.map(note => <div key={note.id} className="mini-row">
          <p className="pre-wrap">{note.body}</p><time>{displayDate(note.created_at, true)}</time></div>)}</div> : <Empty title="No recruiter notes" />}
      </Section>}
      {action === 'withdraw' && <Confirm title="Withdraw this application?" detail="Withdrawing closes the application and cancels upcoming interview rounds for this job."
        confirmLabel="Withdraw application" close={() => setAction('')} action={async () => {
          await api.post('/applications/' + id + '/withdraw'); refresh('Application withdrawn.')
        }} />}
      {action === 'stage' && <Dialog title="Update application stage" close={() => setAction('')}>
        <p>Selection and rejection close this application and cancel upcoming rounds.</p>
        <FieldsForm fields={[{ key: 'status', label: 'New stage', type: 'select', required: true, options: stages },
          { key: 'comment', label: 'Comment visible to student', type: 'textarea', wide: true }]} cancel={() => setAction('')}
          submit="Confirm stage change" save={async data => {
            await api.patch('/applications/' + id + '/status', data); refresh('Application stage updated.')
          }} />
      </Dialog>}
      {action === 'schedule' && <Dialog title="Schedule interview" close={() => setAction('')}>
        <FieldsForm fields={interviewFields.slice(0, 4)} submit="Schedule interview" cancel={() => setAction('')} save={async data => {
          await api.post('/applications/' + id + '/interviews', data); refresh('Interview scheduled.')
        }} />
      </Dialog>}
      {action === 'note' && <Dialog title="Add recruiter note" close={() => setAction('')}>
        <FieldsForm fields={[{ key: 'body', label: 'Note', type: 'textarea', required: true, wide: true }]} cancel={() => setAction('')} save={async data => {
          await api.post('/applications/' + id + '/notes', data); refresh('Recruiter note saved.')
        }} />
      </Dialog>}
    </div>
  }}</Resource>
}

export function InterviewsPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [edit, setEdit] = useState<Interview | null>(null)
  const toast = useToast()
  const upcoming = params.get('upcoming') || ''
  const awaiting = user?.role !== 'student' && params.get('awaiting_result_only') === 'true'
  const list = useListing<Interview>('/interviews', { upcoming: awaiting ? '' : upcoming,
    awaiting_result_only: awaiting ? 'true' : '', application_id: params.get('application_id') || '' })
  return <div className="stack"><Heading title="Interview schedule" description="View scheduled rounds, completed interviews, and past results." />
    <Section title="Interview rounds" action={user?.role !== 'student' && <Link className="text-link" to="/applications">Schedule from an application</Link>}>
      <ListControls list={list}><SelectFilter title="Periods" value={awaiting ? 'awaiting' : upcoming} update={value => {
        const next = setParam(params, 'awaiting_result_only', value === 'awaiting' ? 'true' : '')
        setParams(setParam(next, 'upcoming', value === 'awaiting' ? '' : value))
      }} options={[{ value: 'true', label: 'Upcoming' }, { value: 'false', label: 'History' },
        ...(user?.role === 'student' ? [] : [{ value: 'awaiting', label: 'Awaiting results' }])]} /></ListControls>
      <Resource result={list}>{data => <DataTable rows={data.items} columns={[
        { title: 'Round', cell: item => <><Link className="table-link" to={'/applications/' + item.application_id}>{item.round_name}</Link>
          <small className="subline">{item.position} · {user?.role === 'student' ? item.company_name : item.student_name}</small></> },
        { title: 'Date and time', cell: item => displayDate(item.scheduled_at, true) },
        { title: 'Location', cell: item => <><MeetingLocation item={item} /><small className="subline">{item.interview_type}</small></> },
        { title: 'Status', cell: item => <Badge value={item.status} /> },
        { title: 'Result', cell: item => item.result || '—' },
        ...(user?.role !== 'student' ? [{ title: 'Manage', cell: (item: Interview) =>
          <button className="btn btn-plain" onClick={() => setEdit(item)}>Edit round</button> }] : []),
      ]} empty="No interview rounds in this period" />}</Resource><Pager list={list} />
    </Section>
    {edit && <Dialog title="Update interview round" close={() => setEdit(null)}>
      <FieldsForm fields={[...interviewFields, { key: 'status', label: 'Interview status', type: 'select', options: interviewStates, required: true }]}
        initial={{ ...edit, scheduled_at: localDateTime(edit.scheduled_at) } as unknown as Values} cancel={() => setEdit(null)}
        save={async data => { await api.put('/interviews/' + edit.id, data); setEdit(null); toast('Interview updated.'); list.reload() }} />
    </Dialog>}
  </div>
}

export function PlacementsPage() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const [status, setStatus] = useState(params.get('status') || '')
  const [decision, setDecision] = useState<'accepted' | 'declined' | null>(null)
  const label = (row: Placement) => row.status === 'selected' ? 'Issue offer' : 'Record joining'
  const [dates, setDates] = useState({ date_from: '', date_to: '' })
  const [showDates, setShowDates] = useState(false)
  const [dateError, setDateError] = useState('')
  const [detail, setDetail] = useState<Placement | null>(null)
  const [edit, setEdit] = useState<Placement | null>(null)
  const toast = useToast()
  const list = useListing<Placement>('/placements', { company_id: params.get('company_id') || '', status, ...dates })
  return <div className="stack"><Heading title={user?.role === 'company' ? 'Hiring history' : 'Placement history'}
    description="Review selected candidates, offers, and joining outcomes." />
    <Section title="Placement records"><ListControls list={list} placeholder={user?.role === 'student' ? 'Search by company or position' : 'Search by student, company, or position'}>
      <SelectFilter title="Offer statuses" value={status} options={placementStates} update={setStatus} />
      <button className="btn btn-secondary" onClick={() => { setDateError(''); setShowDates(true) }}><SlidersHorizontal size={17} aria-hidden /> Selection dates</button>
      {(dates.date_from || dates.date_to) && <button className="btn btn-plain" onClick={() => setDates({ date_from: '', date_to: '' })}>Clear dates</button>}
    </ListControls><Resource result={list}>{data => <DataTable rows={data.items} columns={[
      { title: 'Position', cell: item => <><button type="button" className="table-link" onClick={() => setDetail(item)}>{item.position}</button>
        <small className="subline">{user?.role === 'student' ? item.company_name : item.student_name + ' · ' + item.company_name}</small></> },
      { title: 'Offered package', cell: item => ctc(item.offered_ctc_lpa) },
      { title: 'Selected', cell: item => displayDate(item.selection_date) }, { title: 'Joining date', cell: item => displayDate(item.joining_date) },
      { title: 'Status', cell: item => <Badge value={item.status} /> }, { title: 'Remarks', cell: item => item.remarks || '—' },
      ...(user?.role === 'student' ? [{ title: 'Action', cell: (item: Placement) =>
        <button className="btn btn-secondary" onClick={() => setDetail(item)}>{item.status === 'offered' ? 'Review offer' : 'View history'}</button> }] : []),
      ...(user?.role === 'admin' ? [{ title: 'Manage', cell: (item: Placement) => ['selected','accepted'].includes(item.status)
        ? <button className="btn btn-plain" onClick={() => setEdit(item)}>{label(item)}</button> : <button className="btn btn-plain" onClick={() => setDetail(item)}>History</button> }] : []),
    ]} />}</Resource><Pager list={list} /></Section>
    {showDates && <Dialog title="Filter by selection date" close={() => setShowDates(false)}>
      {dateError && <Alert>{dateError}</Alert>}
      <FieldsForm fields={[{ key: 'date_from', label: 'Selected from', type: 'date' },
        { key: 'date_to', label: 'Selected through', type: 'date' }]} initial={dates} submit="Apply dates"
        cancel={() => setShowDates(false)} save={async values => {
          const date_from = String(values.date_from || ''), date_to = String(values.date_to || '')
          if (date_from && date_to && date_from > date_to) { setDateError('The end date must follow the start date.'); return }
          setDates({ date_from, date_to }); setShowDates(false)
        }} />
    </Dialog>}
    {decision && detail && <Confirm title={decision === 'accepted' ? 'Accept this offer?' : 'Decline this offer?'}
      detail={detail.position + ' · ' + detail.company_name + '. Your decision will be recorded.'}
      close={() => setDecision(null)} feedback="Decision recorded." action={async () => {
        await api.post('/placements/' + detail.id + '/decision?decision=' + decision)
        setDetail(null); setStatus(''); list.reload()
      }} />}
    {detail && !decision && <Dialog title={detail.position} close={() => setDetail(null)}>
      <dl className="facts">
        <div><dt>Company</dt><dd>{detail.company_name}</dd></div>
        <div><dt>Candidate</dt><dd>{detail.student_name}</dd></div>
        <div><dt>Offer status</dt><dd><Badge value={detail.status} /></dd></div>
        <div><dt>Offered package</dt><dd>{ctc(detail.offered_ctc_lpa)}</dd></div>
        <div><dt>Selection date</dt><dd>{displayDate(detail.selection_date)}</dd></div>
        {detail.issued_at && <div><dt>Offer issued</dt><dd>{displayDate(detail.issued_at,true)}</dd></div>}
        {detail.decided_at && <div><dt>{detail.status === 'declined' ? 'Declined' : 'Accepted'}</dt><dd>{displayDate(detail.decided_at,true)}</dd></div>}
        <div><dt>Joining date</dt><dd>{displayDate(detail.joining_date)}</dd></div>
        <div><dt>Hiring remarks</dt><dd>{detail.remarks || '—'}</dd></div>
      </dl>
      <div className="form-actions"><Link className="btn btn-secondary" to={'/applications/' + detail.application_id}>View application</Link>
        {user?.role === 'student' && detail.status === 'offered' && <>
          <button className="btn btn-secondary" onClick={() => setDecision('declined')}>Decline offer</button>
          <button className="btn btn-primary" onClick={() => setDecision('accepted')}>Accept offer</button></>}
        {user?.role === 'admin' && ['selected','accepted'].includes(detail.status) &&
          <button className="btn btn-primary" onClick={() => { setEdit(detail); setDetail(null) }}>{label(detail)}</button>}</div>
    </Dialog>}
    {edit && <Dialog title={label(edit)} close={() => setEdit(null)}>
      <FieldsForm submit={label(edit)} fields={edit.status === 'accepted'
        ? [{ key: 'joining_date', label: 'Joining date', type: 'date', required: true }]
        : [{ key: 'offered_ctc_lpa', label: 'Offered package (LPA)', type: 'number', min: 0, max: 1000, step: '0.01' },
        { key: 'remarks', label: 'Hiring remarks', type: 'textarea', wide: true }]} initial={edit as unknown as Values}
        save={async data => { await api.patch('/placements/' + edit.id, { ...data, status: edit.status === 'selected' ? 'offered' : 'joined' }); setEdit(null); toast('Placement record updated.'); list.reload() }}
        cancel={() => setEdit(null)} />
    </Dialog>}
  </div>
}

