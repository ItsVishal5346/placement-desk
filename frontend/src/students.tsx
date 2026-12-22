import { ImportRoster, Verification } from './campus'
import { useState } from 'react'
import { FileText, Plus, UserRound, UserRoundPlus } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, displayDate, humanize, useListing, useResource } from './api'
import { useAuth } from './auth-context'
import { useToast } from './feedback'
import type { Student, Values } from './types'
import { Alert, approvalOptions, Badge, Confirm, DataTable, Dialog, Empty, FieldsForm, FileLink, Heading, ListControls, Pager,
  Resource, Section, SecureImage, SelectFilter, UploadForm } from './ui'
import type { Field } from './ui'

const personal: Field[] = [
  { key: 'name', label: 'Full name', required: true, minLength: 2, maxLength: 120 },
  { key: 'phone', label: 'Phone', maxLength: 40 }, { key: 'address', label: 'Address', maxLength: 300, wide: true },
  { key: 'city', label: 'City', maxLength: 100 }, { key: 'state', label: 'State', maxLength: 100 },
  { key: 'linkedin', label: 'LinkedIn URL', type: 'url', maxLength: 500 }, { key: 'github', label: 'GitHub URL', type: 'url', maxLength: 500 },
  { key: 'portfolio', label: 'Portfolio URL', type: 'url', maxLength: 500 },
]
const professional: Field[] = [
  { key: 'domain', label: 'Area of interest', maxLength: 120 },
  { key: 'experience_months', label: 'Experience (months)', type: 'number', min: 0, max: 1000 },
  { key: 'experience', label: 'Work experience', type: 'textarea', wide: true },
  { key: 'internships', label: 'Internships', type: 'textarea', wide: true },
  { key: 'hobbies', label: 'Hobbies', type: 'textarea', wide: true },
]
const academics: Field[] = [
  { key: 'college', label: 'College', maxLength: 180 }, { key: 'department', label: 'Department', maxLength: 120 },
  { key: 'degree', label: 'Degree', placeholder: 'BE', maxLength: 100 },
  { key: 'qualification', label: 'Qualification', placeholder: 'BE AI & Data Science', maxLength: 120 },
  { key: 'specialization', label: 'Specialization', maxLength: 120 }, { key: 'current_term', label: 'Current semester or year', maxLength: 60 },
  { key: 'passout_year', label: 'Passout year', type: 'number', min: 1990, max: 2100 },
  { key: 'cgpa', label: 'CGPA (out of 10)', type: 'number', min: 0, max: 10, step: '0.01' },
  { key: 'percentage', label: 'Percentage', type: 'number', min: 0, max: 100, step: '0.01' },
  { key: 'backlogs', label: 'Active backlogs', type: 'number', min: 0, max: 1000 },
  { key: 'history', label: 'Academic history', type: 'textarea', wide: true },
]
const lists: Record<'skills' | 'projects' | 'certifications', { title: string; singular: string; fields: Field[] }> = {
  skills: { title: 'Skills and tools', singular: 'skill', fields: [{ key: 'name', label: 'Skill', required: true, maxLength: 100 },
    { key: 'kind', label: 'Type', type: 'select', options: ['technical', 'language', 'tool'], required: true }] },
  projects: { title: 'Projects', singular: 'project', fields: [{ key: 'name', label: 'Project name', required: true, maxLength: 160 },
    { key: 'domain', label: 'Domain', maxLength: 100 }, { key: 'description', label: 'Description', type: 'textarea', wide: true },
    { key: 'technologies', label: 'Technologies', maxLength: 500 }, { key: 'link', label: 'Project URL', type: 'url', maxLength: 500 },
    { key: 'github', label: 'GitHub URL', type: 'url', maxLength: 500 }] },
  certifications: { title: 'Certifications', singular: 'certification', fields: [
    { key: 'name', label: 'Certification name', required: true, maxLength: 160 },
    { key: 'issuer', label: 'Issuer', maxLength: 120 }, { key: 'link', label: 'Credential URL', type: 'url', maxLength: 500 }] },
}
type Group = keyof typeof lists
const studentTabs = [{ key: 'personal', label: 'Personal' }, { key: 'academics', label: 'Academics' },
  { key: 'professional', label: 'Professional' }, { key: 'portfolio', label: 'Skills & projects' }, { key: 'files', label: 'Resume & photo' }]

export function StudentsPage() {
  const [params, setParams] = useSearchParams()
  const [dept, setDept] = useState('')
  const [year, setYear] = useState('')
  const [filters, setFilters] = useState({ department: '', passout_year: '' })
  const [invite, setInvite] = useState(false)
  const [inviteURL, setInviteURL] = useState('')
  const approval = params.get('approval') || ''
  const list = useListing<Student>('/students', { ...filters, approval })
  return <div className="stack"><Heading title="Students" description="Review registrations, profiles, and placement eligibility."
    action={<><ImportRoster reload={list.reload} /><button className="btn btn-primary" onClick={() => { setInviteURL(''); setInvite(true) }}><UserRoundPlus size={17} /> Invite student</button></>} />
    <Section title="Student directory">
      <ListControls list={list} placeholder="Search name, email, or student ID"><SelectFilter title="Approval statuses" value={approval}
        options={approvalOptions} update={value => setParams(value ? { approval: value } : {})} /></ListControls>
      <form className="list-controls filter-row" onSubmit={event => {
        event.preventDefault(); setFilters({ department: dept.trim(), passout_year: year })
      }}><label className="filter-label"><span>Department</span><input value={dept} onChange={event => setDept(event.target.value)} /></label>
        <label className="filter-label"><span>Passout year</span><input type="number" value={year} min={1990} max={2100} onChange={event => setYear(event.target.value)} /></label>
        <button className="btn btn-secondary">Apply filters</button></form>
      <Resource result={list}>{data => <DataTable rows={data.items} columns={[
        { title: 'Student', cell: item => <Link className="table-link" to={'/students/' + item.id}>{item.user.name}<small className="subline">{item.student_code}</small></Link> },
        { title: 'Academics', cell: item => <Link className="table-link" to={'/students/' + item.id + '?tab=academics'}>{item.correction ? 'Correction' : item.academic_verified ? 'Verified' : 'Review'}</Link> },
        { title: 'Department', cell: item => String(item.academics.department || '—') },
        { title: 'Passout year', cell: item => item.academics.passout_year || '—' },
        { title: 'Registration', cell: item => <Badge value={item.user.approval} /> },
        { title: 'Participation', cell: item => <Badge value={!item.placement_enabled ? 'disabled' : item.opted_out ? 'opted_out' : 'enabled'} /> },
        { title: 'Profile', cell: item => item.completion + '%' },
      ]} />}</Resource><Pager list={list} />
    </Section>
    {invite && <Dialog title={inviteURL ? 'Student invitation created' : 'Invite a student'} close={() => setInvite(false)}>
      {inviteURL ? <div className="stack-tight"><Alert success>The invitation expires in 48 hours.</Alert>
        <label className="field"><span>Invitation link to share</span><input readOnly value={inviteURL} onFocus={event => event.target.select()} /></label>
        <a className="text-link" href={inviteURL}>Open invitation</a>
      </div> : <FieldsForm submit="Create invitation" fields={[
        { key: 'name', label: 'Full name', required: true, minLength: 2 },
        { key: 'student_code', label: 'College student ID', required: true, maxLength: 40 },
        { key: 'email', label: 'Email address', type: 'email', required: true, wide: true },
      ]} cancel={() => setInvite(false)} save={async data => {
        const response = await api.post('/auth/invite/student', data)
        setInviteURL(response.data.invitation_url); list.reload()
      }} />}
    </Dialog>}
  </div>
}

export function StudentProfile({ admin = false }: { admin?: boolean }) {
  const { id } = useParams()
  const { updateUser } = useAuth()
  const [params, updateParams] = useSearchParams()
  const endpoint = admin ? '/students/' + id : '/students/me'
  const result = useResource<Student>(endpoint)
  const toast = useToast()
  const [review, setReview] = useState(false)
  const [placement, setPlacement] = useState(false)
  const [edit, setEdit] = useState<{ key: Group; index: number } | null>(null)
  const [remove, setRemove] = useState<{ key: Group; index: number } | null>(null)
  const requested = params.get('tab')
  const tab = studentTabs.some(item => item.key === requested) ? requested : 'personal'
  return <Resource result={result}>{student => {
    const basic: Values = {
      name: student.user.name, phone: student.phone, address: student.address, city: student.city, state: student.state,
      linkedin: student.linkedin, github: student.github, portfolio: student.portfolio, domain: student.domain,
      experience: student.experience, experience_months: student.experience_months, internships: student.internships, hobbies: student.hobbies,
    }
    const payload = { ...basic, academics: student.academics, skills: student.skills, projects: student.projects, certifications: student.certifications }
    const save = async (change: Values | Partial<typeof payload>) => {
      const response = await api.put<Student>(endpoint, { ...payload, ...change })
      if (!admin) updateUser(response.data.user)
      toast('Student profile saved.'); result.reload()
    }
    const photo = student.files.find(file => file.kind === 'student_photo')
    const resume = student.files.find(file => file.kind === 'resume')
    return <div className="stack"><Heading title={admin ? student.user.name : 'My profile'}
      description={admin ? 'Student profile and placement participation' : 'Maintain the information used to match you with campus openings.'}
      back={admin ? ['/students', 'Student directory'] : undefined}
      action={admin && <><button className="btn btn-secondary" onClick={() => setPlacement(true)}>
        {student.placement_enabled ? 'Disable eligibility' : 'Enable eligibility'}</button>
        <button className="btn btn-primary" onClick={() => setReview(true)}>Review registration</button></>} />
      
      <div className="profile-summary panel">
        <div className="profile-portrait">{photo ? <SecureImage file={photo} /> : <UserRound size={28} />}</div>
        <div><strong>{student.user.name}</strong><p>{student.user.email} · {student.student_code}</p>
          <Badge value={student.user.approval} />{student.opted_out && <Badge value="opted_out" />}</div>
        <div className="profile-progress"><strong>{student.completion}% complete</strong>
          <progress aria-label="Profile completion" value={student.completion} max={100} /></div>
      </div>
      {!!student.required_missing.length && <Alert tone="info">Required before applying · {student.required_missing.join(', ')}</Alert>}
      <nav className="tabs" aria-label="Student profile sections">{studentTabs.map(item =>
        <button key={item.key} type="button" className={tab === item.key ? 'current' : ''} aria-pressed={tab === item.key}
          onClick={() => { updateParams(item.key === 'personal' ? {} : { tab: item.key }) }}>{item.label}</button>)}</nav>
      {tab === 'personal' && <Section title="Personal details"><FieldsForm fields={personal} initial={basic} save={save} /></Section>}
      {tab === 'academics' && <Section title="Academic details" description="Enter CGPA, percentage, or both as recorded by your college.">
        <Verification student={student} reload={result.reload} />
        {student.academic_verified && !admin ? <dl className="facts panel-body">{academics.map(field =>
          <div key={field.key}><dt>{field.label}</dt><dd>{student.academics[field.key] ?? '—'}</dd></div>)}</dl> :
          <FieldsForm fields={academics} initial={student.academics} save={values => save({ academics: values })} />}</Section>}
      {tab === 'professional' && <Section title="Professional details"><FieldsForm fields={professional} initial={basic} save={save} /></Section>}
      {tab === 'portfolio' && (Object.keys(lists) as Group[]).map(key => {
        const config = lists[key]
        return <Section title={config.title} key={key} action={<button className="btn btn-secondary" onClick={() => setEdit({ key, index: -1 })}><Plus size={16} /> Add {config.singular}</button>}>
          {student[key].length ? <div className="mini-list">{student[key].map((item: Values, index) =>
            <div className="mini-row" key={index}><div><strong>{item.name}</strong><small>{String(item.description || item.issuer || (item.kind ? humanize(String(item.kind)) : ''))}</small></div>
              <div className="actions"><button className="btn btn-plain" onClick={() => setEdit({ key, index })}>Edit</button>
                <button className="btn btn-plain danger-text" onClick={() => setRemove({ key, index })}>Remove</button></div></div>)}</div>
            : <Empty title={'No ' + config.title.toLowerCase() + ' added'} />}
        </Section>
      })}
      {tab === 'files' && <div className="dashboard-two">
        <Section title="Resume" description="PDF, up to the configured upload limit.">
          <div className="panel-body">{resume ? <FileLink file={resume} /> : <p className="muted"><FileText size={15} /> No resume uploaded</p>}</div>
          <UploadForm endpoint={'/files/student/resume' + (admin ? '?student_id=' + id : '')}
            label={resume ? 'Replace PDF resume' : 'Select PDF resume'} accept=".pdf,application/pdf" saved={result.reload} />
        </Section>
        <Section title="Profile photograph" description="JPG, PNG or WebP.">
          <UploadForm endpoint={'/files/student/student_photo' + (admin ? '?student_id=' + id : '')}
            label={photo ? 'Replace photograph' : 'Select photograph'} accept=".jpg,.jpeg,.png,.webp" saved={result.reload} />
        </Section>
      </div>}
      {edit && <Dialog title={(edit.index < 0 ? 'Add ' : 'Edit ') + lists[edit.key].singular} close={() => setEdit(null)}>
        <FieldsForm fields={lists[edit.key].fields} initial={student[edit.key][edit.index]} cancel={() => setEdit(null)} save={async values => {
          const entries: Values[] = [...student[edit.key]]
          if (edit.index < 0) entries.push(values)
          else entries[edit.index] = values
          await save({ [edit.key]: entries }); setEdit(null)
        }} />
      </Dialog>}
      {remove && <Confirm title={'Remove ' + lists[remove.key].singular + '?'} detail={String(student[remove.key][remove.index].name)}
        confirmLabel="Remove" close={() => setRemove(null)}
        action={() => save({ [remove.key]: student[remove.key].filter((_, index) => index !== remove.index) })} />}
      {review && <Dialog title="Review student registration" close={() => setReview(false)}>
        <FieldsForm fields={[{ key: 'approval', label: 'Decision', type: 'select', options: ['approved', 'rejected'], required: true },
          { key: 'note', label: 'Message to student', type: 'textarea', wide: true }]} submit="Confirm decision" cancel={() => setReview(false)}
          save={async values => { await api.patch(endpoint + '/approval', values); setReview(false); toast('Registration reviewed.'); result.reload() }} />
      </Dialog>}
      {placement && <Confirm title={student.placement_enabled ? 'Disable placement eligibility?' : 'Enable placement eligibility?'}
        detail={student.placement_enabled ? 'The student will be unable to submit new job applications.' : 'The student may apply for openings when eligible.'}
        close={() => setPlacement(false)} action={async () => {
          await api.patch(endpoint + '/placement', { enabled: !student.placement_enabled }); result.reload()
        }} />}
    </div>
  }}</Resource>
}

export function StudentSettings() {
  const result = useResource<Student>('/students/me')
  const [confirm, setConfirm] = useState(false)
  return <div className="stack"><Heading title="Settings" description="Manage your placement participation and account details." />
    <Resource result={result}>{student => <>
      <Section title="Placement participation"><div className="panel-body stack-tight">
        <div><Badge value={student.opted_out ? 'opted_out' : 'enabled'} /></div>
        <p>Change whether you can submit new applications. View and manage existing applications from your Applications page.</p>
        <button className="btn btn-secondary" onClick={() => setConfirm(true)}>{student.opted_out ? 'Rejoin placements' : 'Opt out of placements'}</button>
      </div></Section>
      <Section title="Account"><dl className="facts panel-body"><div><dt>Email address</dt><dd>{student.user.email}</dd></div>
        <div><dt>Registered</dt><dd>{displayDate(student.user.created_at)}</dd></div></dl></Section>
      {confirm && <Confirm title={student.opted_out ? 'Rejoin placements?' : 'Opt out of placements?'}
        detail={student.opted_out ? 'You can apply for future openings when eligible.' : 'Your account cannot apply for new jobs while opted out.'}
        close={() => setConfirm(false)} action={async () => {
          await api.patch('/students/me/opt-out', { enabled: !student.opted_out }); result.reload()
        }} />}
    </>}</Resource>
  </div>
}
