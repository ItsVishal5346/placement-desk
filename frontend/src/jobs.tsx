import { Drive } from './campus'
import { useState } from 'react'
import { BriefcaseBusiness, Building2, CalendarDays, MapPin, Plus, SlidersHorizontal, X } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ctc, displayDate, humanize, localDateTime, message, useListing, useResource } from './api'
import { useAuth } from './auth-context'
import { useToast } from './feedback'
import type { Company, Job, Page, Student, Values } from './types'
import { Alert, Badge, Confirm, DataTable, Dialog, Empty, FieldsForm, Heading, jobStatuses, ListControls, Pager,
  Resource, Section, SelectFilter } from './ui'
import type { Field } from './ui'

const employment = ['Full-time', 'Part-time', 'Internship', 'Contract']
const criteriaFields: Field[] = [
  { key: 'qualifications', label: 'Eligible qualifications', placeholder: 'BE, BTech' },
  { key: 'specializations', label: 'Departments or specializations', placeholder: 'Computer Engineering, Information Technology' },
  { key: 'required_skills', label: 'Required skills', placeholder: 'Python, SQL', help: 'Separate skills with commas. All listed skills are required.' },
  { key: 'preferred_skills', label: 'Preferred skills', placeholder: 'Git, Power BI' },
  { key: 'passout_year', label: 'Passout year', type: 'number', min: 1990, max: 2100 },
  { key: 'minimum_cgpa', label: 'Minimum CGPA', type: 'number', min: 0, max: 10, step: '0.01' },
  { key: 'minimum_percentage', label: 'Minimum percentage', type: 'number', min: 0, max: 100, step: '0.01' },
  { key: 'max_backlogs', label: 'Maximum active backlogs', type: 'number', min: 0, max: 1000 },
  { key: 'minimum_experience_months', label: 'Minimum experience (months)', type: 'number', min: 0, max: 1000 },
  { key: 'eligible_cities', label: 'Eligible candidate cities', placeholder: 'Pune, Mumbai' },
  { key: 'required_certifications', label: 'Required certifications', placeholder: 'AWS Cloud Practitioner' },
]
const jobFields: Field[] = [
  { key: 'position', label: 'Position', required: true, minLength: 2, maxLength: 160 },
  { key: 'domain', label: 'Job domain', maxLength: 120 }, { key: 'location', label: 'Job location', maxLength: 160 },
  { key: 'ctc_lpa', label: 'Package (LPA)', type: 'number', min: 0, max: 1000, step: '0.01' },
  { key: 'employment_type', label: 'Employment type', type: 'select', options: employment, required: true },
  { key: 'contract_type', label: 'Contract type', maxLength: 60 },
  { key: 'openings', label: 'Number of openings', type: 'number', required: true, min: 1, max: 10000 },
  { key: 'deadline', label: 'Application deadline', type: 'datetime-local', required: true },
  { key: 'description', label: 'Job description', type: 'textarea', required: true, wide: true, minLength: 5 },
]
const jobFilters: Field[] = [
  { key: 'company', label: 'Company' }, { key: 'position', label: 'Job position' }, { key: 'location', label: 'Location' },
  { key: 'domain', label: 'Domain' }, { key: 'skill', label: 'Skill' }, { key: 'qualification', label: 'Qualification' },
  { key: 'employment_type', label: 'Employment type', type: 'select', options: employment },
  { key: 'min_ctc', label: 'Minimum package (LPA)', type: 'number', min: 0, step: '0.01' },
]
const asFilters = (data: Values) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value ?? '')]))

export function JobsPage() {
  const { user } = useAuth()
  const [query, setQuery] = useSearchParams()
  const [showFilters, setShowFilters] = useState(false)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const student = user?.role === 'student'
  const state = query.get('status') || ''
  const eligible = student && query.get('eligible_only') === 'true'
  const active = !student && query.get('active_only') === 'true'
  const publishable = user?.role === 'admin' && query.get('publishable') === 'true'
  const companyId = query.get('company_id') || ''
  const applied = jobFilters.filter(field => filters[field.key])
  const list = useListing<Job>('/jobs', { ...filters, status: state, company_id: companyId,
    eligible_only: eligible ? 'true' : '', active_only: active ? 'true' : '', publishable: publishable ? 'true' : '' })
  const toggleQuery = (key: string, enabled: boolean) => {
    const next = new URLSearchParams(query)
    if (enabled) next.set(key, 'true')
    else next.delete(key)
    setQuery(next)
  }
  return <div className="stack">
    <Heading title={student ? 'Explore job openings' : 'Job requirements'}
      description={student ? 'Browse campus opportunities and see how your profile matches.' : 'Manage job submissions, approvals, and published opportunities.'}
      action={!student && <Link className="btn btn-primary" to="/jobs/new"><Plus size={17} /> New requirement</Link>} />
    <Section title={student ? 'Available opportunities' : 'Openings directory'}>
      <ListControls list={list} placeholder="Search jobs or companies">
        {!student && <SelectFilter title="Statuses" value={state} options={jobStatuses} update={value => {
          const next = new URLSearchParams(query)
          if (value) next.set('status', value)
          else next.delete('status')
          if (value !== 'published') next.delete('active_only')
          if (value !== 'approved') next.delete('publishable')
          setQuery(next)
        }} />}
        {student && <label className="filter-label filter-check"><input type="checkbox" checked={!!eligible}
          onChange={event => toggleQuery('eligible_only', event.target.checked)} /> Eligible only</label>}
        <button className="btn btn-secondary" onClick={() => setShowFilters(true)}><SlidersHorizontal size={17} aria-hidden /> Filters{applied.length ? ' (' + applied.length + ')' : ''}</button>
      </ListControls>
      {(active || publishable || companyId || applied.length > 0) && <div className="filter-chips" aria-label="Active filters">
        {publishable && <button className="filter-chip" onClick={() => toggleQuery('publishable', false)}>Ready to publish <X size={14} aria-hidden /></button>}
        {active && <button className="filter-chip" onClick={() => toggleQuery('active_only', false)}>Active openings <X size={14} aria-hidden /></button>}
        {companyId && <button className="filter-chip" onClick={() => toggleQuery('company_id', false)}>Selected company <X size={14} aria-hidden /></button>}
        {applied.map(field => <button className="filter-chip" key={field.key} onClick={() => setFilters(current => ({ ...current, [field.key]: '' }))}>
          {field.label} · {filters[field.key]} <X size={14} aria-hidden /></button>)}
        {applied.length > 1 && <button className="btn btn-plain" onClick={() => setFilters({})}>Clear filters</button>}
      </div>}
      <Resource result={list}>{data => student ? (data.items.length ? <div className="job-grid">
        {data.items.map(job => <article className="job-card" key={job.id}><div className="job-card-top">
          <span className="metric-icon violet"><Building2 size={20} /></span>
          <Badge value={job.application_id ? 'applied' : job.opted_out ? 'opted_out' : job.eligibility?.status || 'published'} />
        </div><h3><Link className="table-link" to={'/jobs/' + job.id}>{job.position}</Link></h3>
          <p>{job.company_name}</p><div className="job-meta"><span><MapPin size={15} />{job.location || 'Location pending'}</span>
            <span><BriefcaseBusiness size={15} />{job.employment_type}</span></div>
          <div className="job-deadline"><CalendarDays size={15} aria-hidden /> Apply by {displayDate(job.deadline, true)}</div>
          {job.eligibility && !job.application_id && !job.opted_out && <div className="match-note">
            {job.eligibility.reasons[0] || (job.eligibility.status === 'eligible' ? 'You meet all required criteria.' : 'Review the eligibility criteria.')}
          </div>}
          <div className="job-card-foot"><strong>{ctc(job.ctc_lpa)}</strong><Link className="text-link" to={'/jobs/' + job.id}>View opening</Link></div>
        </article>)}</div> : <Empty title="No jobs match your search" />)
        : <DataTable rows={data.items} columns={[
          { title: 'Position', cell: job => <Link className="table-link" to={'/jobs/' + job.id}>{job.position}</Link> },
          { title: 'Company', cell: job => job.company_name }, { title: 'Location', cell: job => job.location || '—' },
          { title: 'Package', cell: job => ctc(job.ctc_lpa) }, { title: 'Deadline', cell: job => displayDate(job.deadline) },
          { title: 'Status', cell: job => <Badge value={job.status} /> },
        ]} />}</Resource>
      <Pager list={list} />
    </Section>
    {showFilters && <Dialog title="Search filters" close={() => setShowFilters(false)}>
      <FieldsForm fields={jobFilters} initial={filters} submit="Apply filters" cancel={() => setShowFilters(false)} save={async data => {
        setFilters(asFilters(data)); setShowFilters(false)
      }} />
    </Dialog>}
  </div>
}

export function JobEditor() {
  const { id } = useParams()
  const [query] = useSearchParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const repost = query.get('repost')
  const sourceId = id || repost
  const source = useResource<Job>(sourceId ? '/jobs/' + sourceId : null)
  const self = useResource<Company>(user?.role === 'company' ? '/companies/me' : null)
  const [companySearch, setCompanySearch] = useState('')
  const companies = useResource<Page<Company>>(user?.role === 'admin' && !sourceId
    ? '/companies?approval=approved&limit=100&q=' + encodeURIComponent(companySearch) : null)
  const fields = (job?: Job): Field[] => [
    ...((user?.role === 'admin' && !job) ? [{ key: 'company_id', label: 'Company', type: 'select' as const, required: true,
      options: (companies.data?.items || []).map(company => ({ value: company.id, label: company.name })) }] : []),
    ...jobFields, ...criteriaFields.map(field => ({ ...field, key: 'criteria_' + field.key, group: 'Eligibility criteria' })),
  ]
  const form = (job?: Job) => {
    const initial: Values = job ? { ...Object.fromEntries(jobFields.map(field => [field.key, job[field.key as keyof Job]])),
      ...Object.fromEntries(Object.entries(job.criteria).map(([key, value]) => ['criteria_' + key, value])),
      deadline: repost ? '' : localDateTime(job.deadline) } as Values : { openings: 1, employment_type: 'Full-time' }
    return <><Section title={job && user?.role === 'admin' ? 'Requirement for ' + job.company_name : 'Job and eligibility details'}
      description="Leave optional eligibility fields blank if they do not apply.">
      {user?.role === 'admin' && !job && <label className="field company-search"><span>Find an approved company</span>
        <input value={companySearch} onChange={event => setCompanySearch(event.target.value)} placeholder="Search by name or location" /></label>}
      {companies.error && <Alert>{companies.error}<button className="btn btn-plain" onClick={companies.reload}>Retry companies</button></Alert>}
      <FieldsForm fields={fields(job)} initial={initial} submit={id ? 'Save and submit for review' : 'Submit requirement'}
        save={async values => {
          const payload = { ...Object.fromEntries(Object.entries(values).filter(([key]) => !key.startsWith('criteria_'))),
            criteria: Object.fromEntries(criteriaFields.map(field => [field.key, values['criteria_' + field.key]])),
            ...((job && user?.role === 'admin') ? { company_id: job.company_id } : {}) }
          const response = id ? await api.put<Job>('/jobs/' + id, payload) : await api.post<Job>('/jobs', payload)
          toast(id ? 'Job requirement updated.' : 'Job requirement submitted.')
          navigate('/jobs/' + response.data.id)
        }} />
    </Section></>
  }
  return <div className="stack"><Heading title={id ? 'Edit job requirement' : repost ? 'Repost an opening' : 'New job requirement'}
    description="The placement cell reviews every requirement before publication." back={['/jobs', 'Job requirements']} />
    {user?.role === 'company' ? <Resource result={self}>{company => company.approval !== 'approved'
      ? <Alert>Your company registration must be approved before you can submit jobs. <Link className="text-link" to="/company-profile">View company profile</Link></Alert>
      : sourceId ? <Resource result={source}>{form}</Resource> : form()}</Resource>
      : sourceId ? <Resource result={source}>{form}</Resource> : form()}
  </div>
}

export function JobDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const result = useResource<Job>('/jobs/' + id)
  const [review, setReview] = useState(false)
  const [optOut, setOptOut] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const student = user?.role === 'student'
  const admin = user?.role === 'admin'
  const actions: Record<string, string[]> = { pending: ['approved', 'rejected'], approved: ['published', 'rejected'], published: ['closed'] }
  return <Resource result={result}>{job => <div className="stack">
    <Heading title={job.position} description={job.company_name} back={['/jobs', student ? 'Job openings' : 'Job requirements']}
      action={<>
        {!student && ['pending', 'approved', 'rejected'].includes(job.status) && <Link to={'/jobs/' + id + '/edit'} className="btn btn-secondary">Edit requirement</Link>}
        {!student && <Link to={'/jobs/new?repost=' + id} className="btn btn-secondary">Repost</Link>}
        {admin && actions[job.status] && <button className="btn btn-primary" onClick={() => setReview(true)}>
          {job.status === 'published' ? 'Close opening' : job.status === 'approved' ? 'Publish opening' : 'Review requirement'}</button>}
      </>} />
    {error && <Alert>{error}</Alert>}
    <div className="detail-grid"><Section title="Overview" action={<Badge value={job.status} />}>
      <div className="detail-meta"><span><MapPin size={17} />{job.location || 'Location pending'}</span>
        <span><BriefcaseBusiness size={17} />{job.employment_type}</span><span><CalendarDays size={17} />Apply by {displayDate(job.deadline, true)}</span></div>
      <div className="description"><p>{job.description}</p><dl className="facts">
        <div><dt>Package</dt><dd>{ctc(job.ctc_lpa)}</dd></div><div><dt>Openings</dt><dd>{job.openings}</dd></div>
        <div><dt>Domain</dt><dd>{job.domain || '—'}</dd></div><div><dt>Contract</dt><dd>{job.contract_type || '—'}</dd></div>
      </dl>{job.review_note && <p className="muted">Review note · {job.review_note}</p>}</div>
    </Section>
    <Section title={student ? 'Your eligibility' : 'Recruitment actions'} action={job.eligibility && <Badge value={job.eligibility.status} />}>
      <div className="panel-body stack-tight">
        {job.eligibility?.reasons.length ? <ul className="bullets">{job.eligibility.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul> : null}
        {!!job.eligibility?.preferred_matches.length && <p>Preferred skills you match · {job.eligibility.preferred_matches.join(', ')}</p>}
        {student && job.application_id && <Link className="btn btn-primary" to={'/applications/' + job.application_id}>View my application</Link>}
        {student && !job.application_id && <>
          {job.opted_out && <Alert>You opted out of this opening.</Alert>}
          {job.accepting_applications && !job.opted_out && <button className="btn btn-primary" disabled={busy || job.eligibility?.status !== 'eligible'}
            onClick={async () => {
              setBusy(true); setError('')
              try {
                const response = await api.post('/jobs/' + id + '/apply')
                toast('Application submitted.')
                navigate('/applications/' + response.data.id)
              }
              catch (cause) { setError(message(cause)) } finally { setBusy(false) }
            }}>{busy ? 'Submitting…' : 'Apply for this job'}</button>}
          {job.accepting_applications && <button className="btn btn-secondary" onClick={() => setOptOut(true)}>
            {job.opted_out ? 'Resume consideration' : 'Opt out of this job'}</button>}
          {job.eligibility?.status === 'pending_information' && <Link className="text-link" to="/profile">Complete my profile</Link>}
        </>}
        {!student && <Link className="btn btn-secondary" to={'/applications?job_id=' + id}>View applications</Link>}
        {admin && <Link className="btn btn-secondary" to={'/jobs/' + id + '/eligible'}>Evaluate students</Link>}
      </div>
    </Section></div>
    <Section title="Eligibility criteria"><dl className="facts panel-body">
      {criteriaFields.filter(field => job.criteria[field.key] !== null && job.criteria[field.key] !== '')
        .map(field => <div key={field.key}><dt>{field.label}</dt><dd>{String(job.criteria[field.key])}</dd></div>)}
      {!criteriaFields.some(field => job.criteria[field.key] !== null && job.criteria[field.key] !== '') && <p>Standard profile and approval requirements apply.</p>}
    </dl></Section>
    {['published', 'closed'].includes(job.status) && <Drive job={job} reload={result.reload} />}
    {review && <Dialog title={job.status === 'published' ? 'Close job opening' : 'Review job requirement'} close={() => setReview(false)}>
      {job.status === 'published' && <p>Closing blocks new applications for this opening. Existing applications can still be managed.</p>}
      <FieldsForm fields={[{ key: 'status', label: 'New status', type: 'select', options: actions[job.status], required: true },
        { key: 'note', label: 'Review note', type: 'textarea', wide: true }]} initial={{ status: actions[job.status].length === 1 ? actions[job.status][0] : '' }}
        submit="Confirm change" cancel={() => setReview(false)} save={async values => {
          await api.patch('/jobs/' + id + '/review', values)
          toast('Job status updated to ' + humanize(String(values.status)).toLowerCase() + '.')
          setReview(false); result.reload()
        }} />
    </Dialog>}
    {optOut && <Confirm title={job.opted_out ? 'Resume consideration?' : 'Opt out of this opening?'}
      detail={job.opted_out ? 'You will be able to apply if the opening is active and your profile qualifies.' : 'The portal will block applications for this opening until you resume consideration.'}
      feedback={job.opted_out ? 'Job consideration resumed.' : 'Job opt-out saved.'}
      action={async () => { await api.patch('/jobs/' + id + '/opt-out', { enabled: !job.opted_out }); result.reload() }}
      close={() => setOptOut(false)} />}
  </div>}</Resource>
}

export function EligibilityPage() {
  const { id } = useParams()
  const [status, setStatus] = useState('')
  const job = useResource<Job>('/jobs/' + id)
  const list = useListing<Student>('/jobs/' + id + '/eligible-students', { eligibility: status })
  return <div className="stack"><Heading title="Evaluate student eligibility" description={job.data?.position}
    back={['/jobs/' + id, 'Job detail']} />
    <Section title="Student matches"><ListControls list={list} placeholder="Search student name or ID">
      <SelectFilter title="Results" options={['eligible', 'not_eligible', 'pending_information']} value={status} update={setStatus} />
    </ListControls><Resource result={list}>{data => <DataTable rows={data.items} columns={[
      { title: 'Student', cell: item => <Link className="table-link" to={'/students/' + item.id}>{item.user.name}<small className="subline">{item.student_code}</small></Link> },
      { title: 'Department', cell: item => String(item.academics.department || '—') },
      { title: 'Result', cell: item => <Badge value={item.eligibility!.status} /> },
      { title: 'Criteria details', cell: item => item.eligibility!.reasons.join(' ') ||
        (item.eligibility!.preferred_matches.length ? 'Preferred: ' + item.eligibility!.preferred_matches.join(', ') : humanize('eligible')) },
    ]} />}</Resource><Pager list={list} /></Section>
  </div>
}

