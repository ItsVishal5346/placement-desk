import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Archive, ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, Download, Eye, EyeOff, FileText, Info, Search, Upload, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, download, humanize, message, readFile, useListing } from './api'
import { useToast } from './feedback'
import type { FileInfo, Values } from './types'

export const roleNames = { admin: 'Placement officer', student: 'Student', company: 'Recruiter' }
export const approvalOptions = ['pending', 'approved', 'rejected']
export const jobStatuses = ['pending', 'approved', 'published', 'rejected', 'closed']
export const appStages = ['applied', 'under_review', 'shortlisted', 'hr_contacted', 'interview_scheduled', 'round_1',
  'round_2', 'final_interview', 'selected', 'rejected', 'withdrawn']
export const interviewStates = ['scheduled', 'completed', 'rescheduled', 'cancelled', 'cleared', 'not_cleared']
export const placementStates = ['selected', 'offered', 'accepted', 'joined', 'declined']
export const terminal = ['selected', 'rejected', 'withdrawn']

export function Brand({ dark = false, to = '/', onClick }: { dark?: boolean; to?: string; onClick?: () => void }) {
  return <Link to={to} onClick={onClick} className={'brand' + (dark ? ' brand-light' : '')}>
    <img src="/symbol.svg" width="36" height="36" alt="" />Placement Desk
  </Link>
}

export function Heading({ title, description, action, back }: { title: string; description?: string; action?: ReactNode; back?: [string, string] }) {
  return <div className="page-heading">
    <div>{back && <Link className="back-link" to={back[0]}><ArrowLeft size={15} />{back[1]}</Link>}
      <h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="actions">{action}</div>}
  </div>
}

export function Badge({ value }: { value: string }) {
  return <span className={'badge badge-' + value.toLowerCase().replaceAll(' ', '_')}><span />{humanize(value)}</span>
}

export function Alert({ children, success = false, tone = success ? 'success' : 'error' }: {
  children: ReactNode; success?: boolean; tone?: 'info' | 'success' | 'error'
}) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : CircleAlert
  return <div className={'alert alert-' + tone} role={tone === 'error' ? 'alert' : 'status'}>
    <Icon size={18} aria-hidden /><div className="alert-content">{children}</div>
  </div>
}

export function Loading() {
  return <div className="loading" role="status" aria-label="Loading content">
    <div className="loading-skeleton" aria-hidden="true"><span /><span /><span /></div>
  </div>
}

export function Empty({ title = 'No records to show', detail }: { title?: string; detail?: string }) {
  return <div className="empty"><span><Archive size={19} aria-hidden /></span><strong>{title}</strong>{detail && <p>{detail}</p>}</div>
}

export function Resource<T>({ result, children }: {
  result: { data?: T; error?: string; loading: boolean; reload: () => void }; children: (data: T) => ReactNode
}) {
  if (result.error && !result.loading) return <Alert>{result.error}<button className="btn btn-plain" onClick={result.reload}>Retry</button></Alert>
  if (result.data === undefined) return result.loading ? <Loading /> : null
  return <>{children(result.data)}</>
}

export function Section({ title, description, action, children }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode
}) {
  return <section className="panel">
    <div className="panel-head"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
    {children}
  </section>
}

export function DataTable<T>({ rows, columns, empty }: {
  rows: T[]; columns: { title: string; cell: (item: T) => ReactNode }[]; empty?: string
}) {
  if (!rows.length) return <Empty title={empty} />
  return <div className="table-scroll" tabIndex={0} role="region" aria-label="Data table"><table role="table">
    <thead role="rowgroup"><tr role="row">{columns.map(col => <th key={col.title} role="columnheader" scope="col">{col.title}</th>)}</tr></thead>
    <tbody role="rowgroup">{rows.map((row, index) => <tr role="row" key={(row as { id?: string }).id ?? index}>
      {columns.map(col => <td role="cell" key={col.title}><span className="mobile-cell-label" aria-hidden>{col.title}</span>
        <div className="cell-value">{col.cell(row)}</div></td>)}</tr>)}</tbody>
  </table></div>
}

export function ListControls<T>({ list, placeholder, children }: {
  list: ReturnType<typeof useListing<T>>; placeholder?: string; children?: ReactNode
}) {
  return <div className="list-controls">
    {placeholder && <form className="search" onSubmit={list.submitSearch}>
      <Search size={17} aria-hidden /><input type="search" aria-label={placeholder} placeholder={placeholder} value={list.search}
        onChange={event => list.setSearch(event.target.value)} />
      {(list.search || list.query) && <button className="icon-button" type="button" aria-label="Clear search" onClick={list.clearSearch}><X size={15} /></button>}
      <button className="btn btn-secondary" type="submit">Search</button>
    </form>}
    {children}
  </div>
}

export function Pager<T>({ list }: { list: ReturnType<typeof useListing<T>> }) {
  const data = list.data
  if (!data) return null
  const count = Math.max(1, Math.ceil(data.total / data.limit))
  return <div className="pager">
    <span>{data.total ? `${(data.page - 1) * data.limit + 1}–${Math.min(data.page * data.limit, data.total)} of ` : ''}{data.total} {data.total === 1 ? 'record' : 'records'}</span>
    <div className="actions">
      <button className="icon-button" aria-label="Previous page" disabled={data.page <= 1 || list.loading}
        onClick={() => list.setPage(data.page - 1)}><ChevronLeft size={17} /></button>
      <span>Page {data.page} of {count}</span>
      <button className="icon-button" aria-label="Next page" disabled={data.page >= count || list.loading}
        onClick={() => list.setPage(data.page + 1)}><ChevronRight size={17} /></button>
    </div>
  </div>
}

export type Option = string | { value: string; label: string }
export type Field = {
  key: string; label: string; type?: 'textarea' | 'number' | 'date' | 'datetime-local' | 'email' | 'url' | 'password' | 'checkbox' | 'select'
  options?: Option[]; required?: boolean; min?: number; max?: number; minLength?: number; maxLength?: number; step?: string
  placeholder?: string; help?: string; wide?: boolean
  autoComplete?: string; group?: string
}

export function FieldsForm({ fields, initial = {}, save, submit = 'Save changes', cancel }: {
  fields: Field[]; initial?: Values; save: (data: Values) => Promise<void>; submit?: string; cancel?: () => void
}) {
  const [error, setError] = useState('')
  const [visiblePassword, setVisiblePassword] = useState(false)
  const formId = useId()
  const groups = new Map<string, Field[]>()
  for (const field of fields) {
    const group = field.group ?? ''
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group)!.push(field)
  }
  const defaults = Object.fromEntries(fields.map(field => [field.key, initial[field.key] ?? (field.type === 'checkbox' ? false : '')]))
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ defaultValues: defaults })
  return <form className="fields-form" aria-busy={isSubmitting} onSubmit={handleSubmit(async values => {
    setError('')
    try {
      const payload: Values = {}
      for (const field of fields) {
        const value = values[field.key]
        payload[field.key] = field.type === 'number' ? (value === '' || value == null ? null : Number(value))
          : field.type === 'datetime-local' && value ? new Date(String(value)).toISOString()
          : field.type === 'date' && !value ? null : value
      }
      await save(payload)
    } catch (cause) {
      setError(message(cause))
    }
  })}>
    {[...groups].map(([group, groupFields]) => <div className="field-group" key={group}>
      {group && <h3>{group}</h3>}
      <div className="field-grid">{groupFields.map(field => {
      const id = formId + '-' + field.key
      const errorText = errors[field.key]?.message
      const describedBy = [field.help && id + '-help', errorText && id + '-error'].filter(Boolean).join(' ')
      const registration = register(field.key, {
        required: field.required ? 'This field is required.' : false,
        minLength: field.minLength ? { value: field.minLength, message: 'Enter at least ' + field.minLength + ' characters.' } : undefined,
      })
      const attributes = { ...registration, id, required: field.required, 'aria-invalid': !!errorText,
        'aria-describedby': describedBy || undefined }
      const input = <input {...attributes} type={field.type === 'password' && visiblePassword ? 'text' : field.type || 'text'}
        placeholder={field.placeholder} min={field.min} max={field.max} autoComplete={field.autoComplete}
        minLength={field.minLength} maxLength={field.maxLength} step={field.step} />
      const label = <label htmlFor={id}>{field.label}{field.required && <span aria-hidden="true" className="required"> *</span>}</label>
      return <div key={field.key} className={'field' + (field.wide ? ' field-wide' : '') + (field.type === 'checkbox' ? ' field-check' : '')}>
        {field.type !== 'checkbox' && label}
        {field.type === 'select' ? <select {...attributes}>
          <option value="">{field.placeholder || 'Select an option'}</option>
          {field.options?.map(option => typeof option === 'string'
            ? <option key={option} value={option}>{humanize(option)}</option>
            : <option key={option.value} value={option.value}>{option.label}</option>)}
        </select> : field.type === 'textarea' ? <textarea {...attributes} rows={3} placeholder={field.placeholder}
          maxLength={field.maxLength ?? 5000} />
          : field.type === 'password' ? <div className="password-input">{input}<button type="button" className="icon-button"
            onClick={() => setVisiblePassword(current => !current)} aria-label={visiblePassword ? 'Hide password' : 'Show password'}>
            {visiblePassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div> : input}
        {field.type === 'checkbox' && label}
        {field.help && <small id={id + '-help'}>{field.help}</small>}
        {errorText && <small id={id + '-error'} className="invalid">{errorText}</small>}
      </div>
    })}</div></div>)}
    {error && <Alert>{error}</Alert>}
    <div className="form-actions">{cancel && <button className="btn btn-secondary" type="button" disabled={isSubmitting} onClick={cancel}>Cancel</button>}
      <button className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : submit}</button></div>
  </form>
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  function requestClose() {
    if (!ref.current?.querySelector('form[aria-busy="true"]')) close()
  }
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog className="dialog" ref={ref} onCancel={event => { event.preventDefault(); requestClose() }} aria-label={title}>
    <div className="dialog-head"><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" onClick={requestClose}><X size={20} /></button></div>
    <div className="dialog-body">{children}</div>
  </dialog>
}

export function Confirm({ title, detail, action, close, confirmLabel = 'Confirm', feedback }: {
  title: string; detail: string; action: () => Promise<void>; close: () => void; confirmLabel?: string; feedback?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  return <Dialog title={title} close={() => { if (!busy) close() }}>
    <p>{detail}</p>{error && <Alert>{error}</Alert>}
    <div className="form-actions"><button className="btn btn-secondary" disabled={busy} onClick={close}>Cancel</button>
      <button className={confirmLabel === 'Confirm' ? 'btn btn-primary' : 'btn btn-danger'} disabled={busy} onClick={async () => {
        setBusy(true)
        try { await action(); if (feedback) toast(feedback); close() }
        catch (cause) { setError(message(cause)); setBusy(false) }
      }}>{busy ? 'Working…' : confirmLabel}</button></div>
  </Dialog>
}

export function FileLink({ file }: { file: FileInfo }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState('')
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const path = '/files/' + file.id
  const open = async (inline: boolean) => {
    setBusy(true)
    setError('')
    try {
      if (inline) setPreview(URL.createObjectURL(await readFile(path)))
      else await download(path, file.filename)
    } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }
  return <div className="file-row"><FileText size={17} aria-hidden /><span className="file-name">{file.filename}</span>
    {file.mime_type === 'application/pdf' && <button className="icon-button" title="Preview PDF" aria-label={'Preview ' + file.filename}
      disabled={busy} onClick={() => void open(true)}><Eye size={17} /></button>}
    <button className="icon-button" title="Download file" aria-label={'Download ' + file.filename} disabled={busy}
      onClick={() => void open(false)}><Download size={17} /></button>
    {error && <span role="alert" className="invalid">{error}</span>}
    {preview && <Dialog title={file.filename} close={() => setPreview('')}>
      <iframe title={'PDF preview of ' + file.filename} src={preview} className="file-preview" />
      <div className="form-actions"><button className="btn btn-secondary" disabled={busy} onClick={() => void open(false)}><Download size={16} /> Download PDF</button></div>
      {error && <Alert>{error}</Alert>}
    </Dialog>}
  </div>
}

export function SecureImage({ file, className }: { file: FileInfo; className?: string }) {
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let url: string | undefined
    const controller = new AbortController()
    readFile('/files/' + file.id, controller.signal).then(data => {
      if (!controller.signal.aborted) { url = URL.createObjectURL(data); setSrc(url); setFailed(false) }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [file, attempt])
  if (failed) return <button className="btn btn-plain" type="button" title="Image unavailable" onClick={() => {
    setFailed(false); setAttempt(current => current + 1)
  }} aria-label={'Retry image preview for ' + file.filename}><CircleAlert size={18} /> Retry</button>
  return src ? <img className={className} src={src} alt={file.filename} /> : null
}

export function UploadForm({ endpoint, label, accept, method = 'put', saved }: {
  endpoint: string; label: string; accept: string; method?: 'put' | 'post'; saved: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    if (busy) return
    setError('')
    setBusy(true)
    try { await api[method](endpoint, data); form.reset(); toast('Upload saved.'); saved() }
    catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }
  return <form className="upload-form" aria-busy={busy} onSubmit={submit}>
    <label className="field"><span>{label}</span><input required type="file" name="file" accept={accept} /></label>
    <button className="btn btn-secondary" disabled={busy}><Upload size={16} />{busy ? 'Uploading…' : 'Upload'}</button>
    {error && <Alert>{error}</Alert>}
  </form>
}

export function SelectFilter({ title, value, update, options }: {
  title: string; value: string; update: (value: string) => void; options: Option[]
}) {
  return <label className="filter-label"><span>{title}</span><select value={value} onChange={event => update(event.target.value)}>
    <option value="">All {title.toLowerCase()}</option>
    {options.map(option => typeof option === 'string'
      ? <option value={option} key={option}>{humanize(option)}</option>
      : <option value={option.value} key={option.value}>{option.label}</option>)}
  </select></label>
}

