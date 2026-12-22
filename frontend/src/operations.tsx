import { useState } from 'react'
import { Bell, Download, Mail, Plus, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ctc, displayDate, download, humanize, message, useListing, useResource } from './api'
import { useAuth } from './auth-context'
import { useToast } from './feedback'
import type { Audit, Company, EmailEvent, FileInfo, Notice, Page, Placement, User, Values, Visit } from './types'
import { Alert, Badge, Confirm, DataTable, Dialog, Empty, FieldsForm, FileLink, Heading, ListControls, Pager,
  Resource, Section, SecureImage, SelectFilter, UploadForm, placementStates, roleNames } from './ui'
import type { Field } from './ui'

const visitFields: Field[] = [
  { key: 'visit_date', label: 'Visit date', type: 'date', required: true },
  { key: 'location', label: 'Location', required: true, maxLength: 160 },
  { key: 'representative', label: 'HR representative', maxLength: 120 }, { key: 'contact', label: 'Contact', maxLength: 160 },
  { key: 'purpose', label: 'Visit purpose', required: true, maxLength: 250 }, { key: 'next_follow_up', label: 'Next follow-up', type: 'date' },
  { key: 'summary', label: 'Discussion summary', type: 'textarea', wide: true },
  { key: 'requirements_discussed', label: 'Job requirements discussed', type: 'textarea', wide: true },
  { key: 'notes', label: 'Additional notes', type: 'textarea', wide: true },
  { key: 'company_upload_allowed', label: 'Allow this company to upload visit photos', type: 'checkbox', wide: true },
]
const roles = Object.entries(roleNames).map(([value, label]) => ({ value, label }))
const companyOptions = (companies: Page<Company> | undefined) => companies?.items.map(company => ({ value: company.id, label: company.name })) || []

export function VisitsPage() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const list = useListing<Visit>('/visits', { company_id: params.get('company_id') || '' })
  return <div className="stack"><Heading title="Company visits" description="Maintain recruitment meetings, follow-ups, and visit photographs."
    action={user?.role === 'admin' && <Link className="btn btn-primary" to="/visits/new"><Plus size={17} /> Add visit</Link>} />
    <Section title="Visit records"><ListControls list={list} placeholder="Search companies, locations, or purpose" />
      <Resource result={list}>{data => <DataTable rows={data.items} columns={[
        { title: 'Purpose', cell: item => <Link className="table-link" to={'/visits/' + item.id}>{item.purpose}</Link> },
        { title: 'Company', cell: item => item.company_name }, { title: 'Visit date', cell: item => displayDate(item.visit_date) },
        { title: 'Location', cell: item => item.location }, { title: 'Follow-up', cell: item => displayDate(item.next_follow_up) },
      ]} />}</Resource><Pager list={list} />
    </Section>
  </div>
}

export function VisitNew() {
  const [search, setSearch] = useState('')
  const companies = useResource<Page<Company>>('/companies?limit=100&q=' + encodeURIComponent(search))
  const navigate = useNavigate()
  return <div className="stack"><Heading title="Add a company visit" back={['/visits', 'Company visits']} />
    <Section title="Visit details"><label className="field company-search"><span>Find company</span><input value={search}
      onChange={event => setSearch(event.target.value)} /></label>
      {companies.error && <Alert>{companies.error}<button className="btn btn-plain" onClick={companies.reload}>Retry companies</button></Alert>}
      <FieldsForm fields={[{ key: 'company_id', label: 'Company', type: 'select', options: companyOptions(companies.data), required: true }, ...visitFields]}
        submit="Create visit" save={async values => {
          const response = await api.post<Visit>('/visits', values); navigate('/visits/' + response.data.id)
        }} />
    </Section>
  </div>
}

export function VisitDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const result = useResource<Visit>('/visits/' + id)
  const [edit, setEdit] = useState(false)
  const [remove, setRemove] = useState<FileInfo | null>(null)
  const toast = useToast()
  const admin = user?.role === 'admin'
  return <Resource result={result}>{visit => <div className="stack"><Heading title={visit.purpose} description={visit.company_name}
    back={['/visits', 'Company visits']} action={admin && <button className="btn btn-primary" onClick={() => setEdit(true)}>Edit visit</button>} />
    
    <Section title="Visit details"><dl className="facts panel-body">
      <div><dt>Visit date</dt><dd>{displayDate(visit.visit_date)}</dd></div><div><dt>Location</dt><dd>{visit.location}</dd></div>
      <div><dt>HR representative</dt><dd>{visit.representative || '—'}</dd></div><div><dt>Contact</dt><dd>{visit.contact || '—'}</dd></div>
      <div><dt>Next follow-up</dt><dd>{displayDate(visit.next_follow_up)}</dd></div>
      <div><dt>Discussion summary</dt><dd>{visit.summary || '—'}</dd></div>
      <div><dt>Requirements discussed</dt><dd>{visit.requirements_discussed || '—'}</dd></div>
      <div><dt>Notes</dt><dd>{visit.notes || '—'}</dd></div>
    </dl></Section>
    <Section title="Visit photos">
      {visit.files.length ? <div className="photo-grid">{visit.files.map(file => <article key={file.id} className="photo-card">
        <SecureImage file={file} /><div><FileLink file={file} />{admin && <button className="icon-button danger-text" aria-label={'Delete ' + file.filename}
          onClick={() => setRemove(file)}><Trash2 size={16} /></button>}</div></article>)}</div> : <Empty title="No visit photographs" />}
      {(admin || visit.company_upload_allowed) && <UploadForm endpoint={'/files/visit/' + id} method="post"
        label="Select visit photo" accept=".jpg,.jpeg,.png,.webp" saved={result.reload} />}
    </Section>
    {edit && <Dialog title="Edit company visit" close={() => setEdit(false)}>
      <FieldsForm fields={visitFields} initial={visit as unknown as Values} cancel={() => setEdit(false)} save={async data => {
        await api.put('/visits/' + id, { ...data, company_id: visit.company_id }); setEdit(false); toast('Visit saved.'); result.reload()
      }} />
    </Dialog>}
    {remove && <Confirm title="Delete this photograph?" detail={remove.filename} close={() => setRemove(null)} confirmLabel="Delete photograph"
      action={async () => { await api.delete('/files/' + remove.id); result.reload() }} />}
  </div>}</Resource>
}

export function NotificationsPage() {
  const { user } = useAuth()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [compose, setCompose] = useState(false)
  const toast = useToast()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const list = useListing<Notice>('/notifications', { unread_only: String(unreadOnly) })
  const unread = list.data?.unread
  const read = async (id: string) => {
    if (busy) return
    setBusy(id); setError('')
    try {
      await api.post(id === 'all' ? '/notifications/read-all' : '/notifications/' + id + '/read')
      window.dispatchEvent(new Event('placement:notifications-changed'))
      list.reload()
      if (id === 'all') toast('All notifications marked as read.')
    }
    catch (cause) { setError(message(cause)) } finally { setBusy('') }
  }
  return <div className="stack"><Heading title="Notifications" description="Updates about registrations, openings, applications, and interviews."
    action={user?.role === 'admin' && <button className="btn btn-primary" onClick={() => setCompose(true)}><Mail size={17} /> Send notification</button>} />
    {error && <Alert>{error}</Alert>}
    <Section title="Inbox" action={<button className="btn btn-secondary" disabled={!unread || !!busy} onClick={() => void read('all')}>Mark all read</button>}>
      <ListControls list={list}><label className="filter-label filter-check">
        <input type="checkbox" checked={unreadOnly} onChange={event => setUnreadOnly(event.target.checked)} /> Unread only
      </label></ListControls>
      <Resource result={list}>{data => data.items.length ? <div className="mini-list">
        {data.items.map(item => <article key={item.id} className={'mini-row notice-row' + (item.read_at ? '' : ' unread')}>
          <span className="metric-icon violet"><Bell size={17} /></span><div>
            {item.href ? <Link to={item.href} className="table-link" onClick={() => { if (!item.read_at) void read(item.id) }}>{item.title}</Link>
              : <strong>{item.title}</strong>}<p>{item.body}</p><small>{displayDate(item.created_at, true)}</small></div>
          {!item.read_at && <button className="btn btn-plain" disabled={!!busy} onClick={() => void read(item.id)}>Mark read</button>}
        </article>)}</div> : <Empty title={unreadOnly ? 'No unread notifications' : 'No notifications yet'} />}</Resource><Pager list={list} />
    </Section>
    {user?.role === 'admin' && <div><Link className="text-link" to="/email-events">View email delivery events</Link></div>}
    {compose && <Dialog title="Send notification" close={() => setCompose(false)}>
      <FieldsForm fields={[{ key: 'title', label: 'Title', required: true, wide: true, minLength: 2, maxLength: 160 },
        { key: 'body', label: 'Message', type: 'textarea', required: true, wide: true, minLength: 2 },
        { key: 'role', label: 'Audience', type: 'select', options: roles, placeholder: 'All active accounts' },
        { key: 'user_id', label: 'Optional user ID', help: 'Copy a user ID from Users and roles to target one account.' },
        { key: 'email', label: 'Also queue an email', type: 'checkbox', wide: true }]} cancel={() => setCompose(false)}
        submit="Send notification" save={async data => {
          const response = await api.post('/notifications/broadcast', { ...data, role: data.role || null, user_id: data.user_id || null })
          setCompose(false); toast('Notification sent to ' + response.data.recipients + ' recipient(s).'); list.reload()
        }} />
    </Dialog>}
  </div>
}

export function UsersPage() {
  const { user } = useAuth()
  const [role, setRole] = useState('')
  const list = useListing<User>('/users', { role })
  const [edit, setEdit] = useState<User | null>(null)
  const [toggle, setToggle] = useState<User | null>(null)
  const toast = useToast()
  return <div className="stack"><Heading title="Users and roles" description="Manage account access and workspace permissions." />
    
    <Section title="Portal accounts"><ListControls list={list} placeholder="Search name or email">
      <SelectFilter title="Roles" value={role} options={roles} update={setRole} />
    </ListControls><Resource result={list}>{data => <DataTable rows={data.items} columns={[
      { title: 'User', cell: item => <><strong>{item.name}</strong><small className="subline">{item.email}</small></> },
      { title: 'Role', cell: item => roleNames[item.role] }, { title: 'Access', cell: item => <Badge value={item.active ? 'enabled' : 'disabled'} /> },
      { title: 'Account ID', cell: item => <small className="record-id">{item.id}</small> },
      { title: 'Manage', cell: item => item.id !== user?.id ? <div className="actions">
        <button className="btn btn-plain" onClick={() => setEdit(item)}>Change role</button>
        <button className="btn btn-plain" onClick={() => setToggle(item)}>{item.active ? 'Disable' : 'Enable'}</button></div> : 'Current account' },
    ]} />}</Resource><Pager list={list} /></Section>
    {edit && <Dialog title={'Change role for ' + edit.name} close={() => setEdit(null)}>
      <FieldsForm fields={[{ key: 'role', label: 'Workspace role', type: 'select', required: true, options: roles }]}
        initial={{ role: edit.role }} cancel={() => setEdit(null)} submit="Confirm role change" save={async data => {
          await api.patch('/users/' + edit.id + '/role', data); setEdit(null); toast('Role updated.'); list.reload()
        }} />
    </Dialog>}
    {toggle && <Confirm title={(toggle.active ? 'Disable ' : 'Enable ') + toggle.name + '?'}
      detail={toggle.active ? 'Existing sessions will be revoked and the account will lose access.' : 'The account can sign in again.'}
      close={() => setToggle(null)} action={async () => {
        await api.patch('/users/' + toggle.id + '/active', { enabled: !toggle.active }); toast('Account access updated.'); list.reload()
      }} />}
  </div>
}

export function AuditPage() {
  const [action, setAction] = useState('')
  const [filter, setFilter] = useState('')
  const list = useListing<Audit>('/audit', { action: filter })
  return <div className="stack"><Heading title="Audit log" description="Review recorded changes to placement data and account permissions." />
    <Section title="Administrative activity"><form className="list-controls" onSubmit={event => { event.preventDefault(); setFilter(action.trim()) }}>
      <label className="filter-label"><span>Action</span><input value={action} onChange={event => setAction(event.target.value)} placeholder="Example: job.published" /></label>
      <button className="btn btn-secondary">Filter log</button></form>
      <Resource result={list}>{data => <DataTable rows={data.items} columns={[
        { title: 'Action', cell: item => humanize(item.action) }, { title: 'Actor', cell: item => item.actor_name },
        { title: 'Record', cell: item => <>{humanize(item.entity)}<small className="subline record-id">{item.entity_id}</small></> },
        { title: 'Details', cell: item => item.detail || '—' }, { title: 'Time', cell: item => displayDate(item.created_at, true) },
      ]} />}</Resource><Pager list={list} />
    </Section>
  </div>
}

export function EmailEventsPage() {
  const list = useListing<EmailEvent>('/email-events')
  return <div className="stack"><Heading title="Email delivery events" back={['/notifications', 'Notifications']}
    description="Review queued, sent, failed, and development email events." />
    <Section title="Delivery log"><Resource result={list}>{data => <DataTable rows={data.items} columns={[
      { title: 'Subject', cell: item => item.subject }, { title: 'Recipient', cell: item => item.recipient },
      { title: 'Status', cell: item => <Badge value={item.status} /> }, { title: 'Attempts', cell: item => item.attempts },
      { title: 'Created', cell: item => displayDate(item.created_at, true) },
    ]} />}</Resource><Pager list={list} /></Section>
  </div>
}

import { Outcomes } from './campus'

export function ReportsPage() {
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const companies = useResource<Page<Company>>('/companies?limit=100')
  const list = useListing<Placement>('/placements', filters)
  const query = new URLSearchParams(filters).toString()
  return <div className="stack"><Heading title="Placement reports" description="Filter recorded placements and export them for review." />
    <Section title="Report filters"><FieldsForm fields={[
      { key: 'company_id', label: 'Company', type: 'select', options: companyOptions(companies.data), placeholder: 'All companies' },
      { key: 'status', label: 'Offer status', type: 'select', options: placementStates, placeholder: 'All statuses' },
      { key: 'date_from', label: 'Selection date from', type: 'date' }, { key: 'date_to', label: 'Selection date to', type: 'date' },
    ]} submit="Apply filters" save={async data => {
      setError('')
      if (data.date_from && data.date_to && String(data.date_from) > String(data.date_to)) {
        setError('The end date must follow the start date.'); return
      }
      setFilters(Object.fromEntries(Object.entries(data).filter(([, value]) => value).map(([key, value]) => [key, String(value)])))
    }} /></Section>
    {error && <Alert>{error}</Alert>}
    <Outcomes query={query} />
    <Section title="Placement report" action={<div className="actions">{['csv', 'xlsx', 'pdf'].map(format =>
      <button key={format} className="btn btn-secondary" disabled={!!busy} onClick={async () => {
        setBusy(format); setError('')
        try { await download('/reports/placements?format=' + format + '&' + query, 'placements.' + format) }
        catch (cause) { setError(message(cause)) } finally { setBusy('') }
      }}><Download size={15} />{busy === format ? 'Preparing…' : format.toUpperCase()}</button>)}</div>}>
      <Resource result={list}>{data => <DataTable rows={data.items} columns={[
        { title: 'Student', cell: item => item.student_name }, { title: 'Company', cell: item => item.company_name },
        { title: 'Position', cell: item => item.position }, { title: 'Package', cell: item => ctc(item.offered_ctc_lpa) },
        { title: 'Selection date', cell: item => displayDate(item.selection_date) }, { title: 'Status', cell: item => <Badge value={item.status} /> },
      ]} />}</Resource><Pager list={list} />
    </Section>
  </div>
}
