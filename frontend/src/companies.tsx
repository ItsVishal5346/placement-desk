import { useState } from 'react'
import { Building2, Plus } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, useListing, useResource } from './api'
import { useToast } from './feedback'
import type { Company, Values } from './types'
import { approvalOptions, Badge, Confirm, DataTable, Dialog, FieldsForm, Heading, ListControls, Pager,
  Resource, Section, SecureImage, SelectFilter, UploadForm } from './ui'
import type { Field } from './ui'

const fields: Field[] = [
  { key: 'name', label: 'Company name', required: true, minLength: 2, maxLength: 160 },
  { key: 'domain', label: 'Industry or domain', maxLength: 120 }, { key: 'location', label: 'Location', maxLength: 150 },
  { key: 'head_office', label: 'Head office', maxLength: 200 }, { key: 'branches', label: 'Branches', type: 'textarea' },
  { key: 'phone', label: 'Phone', maxLength: 40 }, { key: 'email', label: 'Company email', type: 'email' },
  { key: 'website', label: 'Website URL', type: 'url', maxLength: 500 }, { key: 'linkedin', label: 'LinkedIn URL', type: 'url', maxLength: 500 },
  { key: 'hr_name', label: 'HR representative', maxLength: 120 }, { key: 'hr_email', label: 'HR email', type: 'email' },
  { key: 'hr_phone', label: 'HR phone', maxLength: 40 }, { key: 'description', label: 'Description', type: 'textarea', wide: true },
]

export function CompaniesPage() {
  const [params, setParams] = useSearchParams()
  const [create, setCreate] = useState(false)
  const navigate = useNavigate()
  const archived = params.get('archived') === 'true'
  const approval = params.get('approval') || ''
  const list = useListing<Company>('/companies', { archived: String(archived), approval })
  return <div className="stack"><Heading title="Companies" description="Manage recruitment partners and company registration requests."
    action={<button className="btn btn-primary" onClick={() => setCreate(true)}><Plus size={17} /> Add company</button>} />
    <Section title="Company directory"><ListControls list={list} placeholder="Search company, domain, or location">
      <SelectFilter title="Approval statuses" value={approval} options={approvalOptions} update={value => {
        const next = new URLSearchParams(params); if (value) next.set('approval', value); else next.delete('approval'); setParams(next)
      }} />
      <label className="filter-label filter-check"><input type="checkbox" checked={archived} onChange={event => {
        const next = new URLSearchParams(params)
        if (event.target.checked) next.set('archived', 'true'); else next.delete('archived')
        setParams(next)
      }} /> Archived companies</label>
    </ListControls><Resource result={list}>{data => <DataTable rows={data.items} columns={[
      { title: 'Company', cell: item => <Link className="table-link" to={'/companies/' + item.id}>{item.name}<small className="subline">{item.company_code}</small></Link> },
      { title: 'Domain', cell: item => item.domain || '—' }, { title: 'Location', cell: item => item.location || '—' },
      { title: 'HR contact', cell: item => item.hr_name || '—' }, { title: 'Registration', cell: item => <Badge value={item.approval} /> },
    ]} />}</Resource><Pager list={list} /></Section>
    {create && <Dialog title="Add company" close={() => setCreate(false)}>
      <FieldsForm fields={fields} cancel={() => setCreate(false)} submit="Create company" save={async data => {
        const response = await api.post<Company>('/companies', data); navigate('/companies/' + response.data.id)
      }} />
    </Dialog>}
  </div>
}

export function CompanyProfile({ admin = false }: { admin?: boolean }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const endpoint = admin ? '/companies/' + id : '/companies/me'
  const result = useResource<Company>(endpoint)
  const [review, setReview] = useState(false)
  const [archive, setArchive] = useState(false)
  const toast = useToast()
  return <Resource result={result}>{company => {
    const logo = company.files.find(file => file.kind === 'company_logo')
    return <div className="stack"><Heading title={admin ? company.name : 'Company profile'}
      description={company.domain || 'Recruiter account and organisation details'} back={admin ? ['/companies', 'Company directory'] : undefined}
      action={admin && !company.archived && <>
        <button className="btn btn-secondary" onClick={() => setArchive(true)}>Archive company</button>
        <button className="btn btn-primary" onClick={() => setReview(true)}>Review registration</button></>} />
      
      <div className="profile-summary panel">
        <div className="profile-portrait">{logo ? <SecureImage file={logo} /> : <Building2 size={28} />}</div>
        <div><strong>{company.name}</strong><p>{company.company_code} {company.location && ' · ' + company.location}</p>
          <Badge value={company.approval} />{company.archived && <Badge value="archived" />}</div>
      </div>
      {(admin || company.approval === 'approved') && <Section title="Recruitment history">
        <div className="quick-actions"><Link to={'/jobs?company_id=' + company.id}>Job openings</Link>
          <Link to={'/applications?company_id=' + company.id}>Applications</Link>
          <Link to={'/placements?company_id=' + company.id}>Hiring records</Link>
          <Link to={'/visits?company_id=' + company.id}>Company visits</Link></div>
      </Section>}
      <Section title="Company details"><FieldsForm fields={fields} initial={company as unknown as Values} save={async data => {
        await api.put(endpoint, data); toast('Company profile saved.'); result.reload()
      }} /></Section>
      <Section title="Company logo" description="Upload a JPG, PNG, or WebP image.">
        <UploadForm endpoint={'/files/company/logo' + (admin ? '?company_id=' + id : '')}
          label={logo ? 'Replace company logo' : 'Select company logo'} accept=".jpg,.jpeg,.png,.webp" saved={result.reload} />
      </Section>
      {review && <Dialog title="Review company registration" close={() => setReview(false)}>
        <FieldsForm fields={[{ key: 'approval', label: 'Decision', type: 'select', options: ['approved', 'rejected'], required: true },
          { key: 'note', label: 'Message to recruiter', type: 'textarea', wide: true }]} submit="Confirm decision" cancel={() => setReview(false)}
          save={async data => { await api.patch(endpoint + '/approval', data); setReview(false); toast('Registration reviewed.'); result.reload() }} />
      </Dialog>}
      {archive && <Confirm title="Archive this company?" detail="Published openings will close and company recruiter access will be disabled. Hiring history remains available to the placement team."
        confirmLabel="Archive company" close={() => setArchive(false)} action={async () => {
          await api.delete(endpoint); navigate('/companies')
        }} />}
    </div>
  }}</Resource>
}
