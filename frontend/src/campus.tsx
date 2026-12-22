import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Upload } from 'lucide-react'
import { api, displayDate, download, localDateTime, message, useResource } from './api'
import { useAuth } from './auth-context'
import { useToast } from './feedback'
import type { Application, Interview, Job, Student } from './types'
import { Alert, Badge, Confirm, DataTable, Dialog, FieldsForm, Resource, Section } from './ui'

type Entry = Pick<Student, 'id' | 'student_code' | 'academics'> & {
  name: string; email: string; duplicate: boolean; link?: string
}

export function ImportRoster({ reload }: { reload: () => void }) {
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File>()
  const [rows, setRows] = useState<Entry[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const done = !!rows[0]?.link
  async function submit() {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      if (file.size > 250000) throw new Error('Split the file into smaller batches.')
      const response = await api.post<Entry[]>('/roster', { content: await file.text(), commit: !!rows.length }, { timeout: 120000 })
      if (rows.length) reload()
      setRows(response.data)
    } catch (cause) {
      setError(file.size > 250000 ? 'Use a CSV under 250 KB.' : message(cause))
    } finally { setBusy(false) }
  }
  return <><button className="btn btn-secondary" onClick={() => {
    setOpen(true); setRows([]); setFile(undefined); setError('')
  }}><Upload size={16} />Import CSV</button>
    {open && <Dialog title="Import student roster" close={() => { if (!busy) setOpen(false) }}>
      {done ? <Alert success>Imported {rows.length} students. Save the activation links before closing. They expire in 48 hours.</Alert>
        : <><a className="text-link" href="/roster.csv" download>Download sample roster</a>
          <label className="field">CSV roster · up to 100 students<input type="file" accept=".csv" disabled={busy}
            onChange={event => { setRows([]); setFile(event.target.files?.[0]); setError('') }} /></label></>}
      {error && <Alert>{error}</Alert>}
      {!!rows.length && <DataTable rows={rows} columns={[
        { title: 'Student', cell: row => <>{row.name} · {row.student_code}<small className="subline">{row.email}</small></> },
        { title: 'Academics', cell: row => <>{row.academics.degree} · {row.academics.department} · {row.academics.passout_year}<small className="subline">{row.academics.college}</small><small className="subline">CGPA {row.academics.cgpa} · {row.academics.backlogs} backlogs</small></> },
        { title: 'Review', cell: row => row.link ? <><Link className="text-link" to={'/students/' + row.id + '?tab=academics'}>Review marks</Link>
          <a className="subline text-link" href={row.link} target="_blank" rel="noreferrer">Activation link</a></> : row.duplicate ? 'Duplicate ID or email' : 'Ready' },
      ]} />}
      {!done && <button className="btn btn-primary" disabled={!file || busy || rows.some(row => row.duplicate)} onClick={submit}>
        {busy ? 'Processing…' : rows.length ? 'Confirm import' : 'Preview roster'}</button>}
    </Dialog>}
  </>
}

export function Verification({ student, reload }: { student: Student; reload: () => void }) {
  const admin = useAuth().user?.role === 'admin'
  const [confirm, setConfirm] = useState(false)
  const toast = useToast()
  return <div className="panel-body stack-tight">
    <Badge value={student.academic_verified ? 'verified' : 'pending verification'} />
    {student.correction && <Alert tone="info">Correction requested · {student.correction}</Alert>}
    {admin && (!student.academic_verified || student.correction) && <button className="btn btn-secondary" onClick={() => setConfirm(true)}>Verify saved academics</button>}
    {confirm && <Confirm title="Verify saved record?" detail="Save edits first. Verification locks the saved marks and closes any correction request."
      close={() => setConfirm(false)} feedback="Academic record verified." action={async () => {
        await api.post('/academics/' + student.id + '/verify', student.academics)
        reload()
      }} />}
    {!admin && student.academic_verified && !student.correction && <FieldsForm fields={[{key:'reason',label:'What should the officer correct?',wide:true,required:true,minLength:3}]}
      submit="Request correction" save={async values => { await api.post('/academics/correction', values); reload(); toast('Request submitted.') }} />}
  </div>
}

export function Drive({ job, reload }: { job: Job; reload: () => void }) {
  const role = useAuth().user?.role
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const result = useResource<{applicants: Application[]; rounds: Interview[]}>('/drives/' + job.id)
  return <Section title="Placement drive" action={role === 'admin' && job.status === 'published' &&
    <button className="btn btn-secondary" onClick={() => setEditing(true)}><CalendarDays size={16} />{job.drive_at ? 'Edit drive' : 'Schedule drive'}</button>}>
    <div className="panel-body stack-tight">
      {job.drive_at ? <p><strong>{displayDate(job.drive_at, true)}</strong> · {job.venue}</p> : <p>Drive date pending</p>}
      {error && <Alert>{error}</Alert>}
      <Resource result={result}>{data => <>
        <h3>{role === 'student' ? 'My attendance' : 'Candidates and attendance'}</h3>
        <DataTable rows={data.applicants} empty="No applications yet" columns={[
          {title:'Candidate',cell:a=><Link className="table-link" to={'/applications/'+a.id}>{a.student_name}</Link>},
          {title:'Stage',cell:a=><Badge value={a.status}/>},
          {title:'Attendance',cell:a=>role === 'student' || !job.drive_at || a.status === 'withdrawn' ? a.attendance || 'Unrecorded' :
            <select aria-label={'Attendance for '+a.student_name} value={a.attendance || ''} disabled={busy} onChange={async event=>{
              setBusy(true); setError('')
              try {
                await api.patch('/attendance/'+a.id+'?value='+event.target.value)
                result.reload(); toast('Attendance recorded.')
              } catch (cause) {setError(message(cause))} finally {setBusy(false)}
            }}><option disabled value="">Unrecorded</option><option value="present">Present</option><option value="absent">Absent</option><option value="excused">Excused</option></select>},
        ]}/>
        <h3>Interview rounds</h3>
        <DataTable rows={data.rounds} empty="No rounds scheduled" columns={[
          {title:'Round',cell:r=><Link className="table-link" to={'/interviews?application_id='+r.application_id}>{r.round_name} · {r.student_name}</Link>},
          {title:'When',cell:r=>displayDate(r.scheduled_at,true)},
          {title:'Venue or link',cell:r=>r.location},
          {title:'Result',cell:r=>r.result || <Badge value={r.status}/>},
        ]}/>
      </>}</Resource>
    </div>
    {editing && <Dialog title="Schedule drive" close={()=>setEditing(false)}>
      <FieldsForm fields={[{key:'drive_at',label:'Drive date and time',type:'datetime-local',required:true},
        {key:'venue',label:'Venue or online meeting link',required:true,maxLength:500}]}
        initial={{drive_at:localDateTime(job.drive_at),venue:job.venue}} submit="Save drive" save={async values=>{
          await api.put('/drives/'+job.id,values);setEditing(false);reload();toast('Drive saved.')
        }}/>
    </Dialog>}
  </Section>
}

export function Outcomes({ query }: {query?:string}) {
  const url = '/reports/outcomes?' + (query || '')
  const result = useResource<Record<string,number>>(url)
  const [error,setError] = useState('')
  return <Section title="Recruitment outcomes" description={query ? 'Selection dates and status narrow the application count to matching placements.' : undefined}
    action={query === undefined ? <Link className="text-link" to="/reports">View reports</Link> :
      <button className="btn btn-secondary" disabled={!result.data} onClick={async()=>{
        setError('')
        try { await download(url+'&export=true','outcomes.csv') } catch(cause) { setError(message(cause)) }
      }}>Export totals CSV</button>}>
    {error && <Alert>{error}</Alert>}
    <Resource result={result}>{data=><div className="outcomes">{Object.entries(data).map(([label,value])=>
      <div key={label}>{label}<strong>{value}</strong></div>)}</div>}</Resource>
  </Section>
}
