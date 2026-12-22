export type Role = 'admin' | 'student' | 'company'
export type Approval = 'pending' | 'approved' | 'rejected'
export interface User {
  id: string; name: string; email: string; role: Role; active: boolean; approval: Approval; created_at: string
}
export interface Page<T> { items: T[]; total: number; page: number; limit: number; unread?: number }
export interface FileInfo { id: string; filename: string; mime_type: string; size: number; kind: string }
export interface Eligibility { status: string; reasons: string[]; preferred_matches: string[] }
export type Values = Record<string, string | number | boolean | null | undefined>
export interface Student {
  academic_verified: boolean; correction: string
  id: string; student_code: string; user: User; completion: number; required_missing: string[]
  academics: Values; skills: { name: string; kind: string }[]; projects: Values[]; certifications: Values[]
  files: FileInfo[]; opted_out: boolean; placement_enabled: boolean; eligibility?: Eligibility
  phone: string; address: string; city: string; state: string; linkedin: string; github: string; portfolio: string
  domain: string; experience: string; experience_months: number | null; internships: string; hobbies: string
}
export interface Company {
  id: string; company_code: string; name: string; domain: string; location: string; head_office: string
  branches: string; phone: string; email: string; linkedin: string; website: string; hr_name: string
  hr_email: string; hr_phone: string; description: string; approval: Approval; archived: boolean; files: FileInfo[]
}
export interface Job {
  drive_at: string | null; venue: string | null
  id: string; company_id: string; position: string; company_name: string; status: string; accepting_applications: boolean
  domain: string; description: string; location: string; ctc_lpa: number | null; employment_type: string; contract_type: string
  openings: number; deadline: string; published_at: string | null; created_at: string; review_note?: string
  criteria: Values; eligibility?: Eligibility; opted_out?: boolean; application_id?: string | null
}
export interface Application {
  attendance?: string
  id: string; student_name: string; student_code: string; position: string; status: string; company_name: string
  created_at: string; job_id: string; company_id: string; student_id: string
}
export interface History { id: string; status: string; comment: string; created_at: string }
export interface Applicant {
  name: string; academic: Values; city: string; domain: string; experience: string
  experience_months: number | null; skills: string[]; resume: FileInfo | null
}
export interface ApplicationDetail extends Application {
  history: History[]; notes?: { id: string; body: string; created_at: string }[]; applicant?: Applicant
}
export interface Interview extends Application {
  application_id: string; round_name: string; scheduled_at: string; location: string
  interview_type: string; feedback?: string; hr_comments?: string; result: string; application_status: string
}
export interface Placement extends Application {
  issued_at: string | null; decided_at: string | null
  application_id: string; offered_ctc_lpa: number | null; selection_date: string; joining_date: string | null; remarks: string
}
export interface Visit {
  id: string; company_id: string; company_name: string; visit_date: string; location: string; representative: string
  contact: string; purpose: string; summary: string; requirements_discussed: string; next_follow_up: string | null
  notes: string; company_upload_allowed: boolean; files: FileInfo[]
}
export interface Notice { id: string; title: string; body: string; href: string; created_at: string; read_at: string | null }
export interface Audit { id: string; action: string; actor_name: string; entity: string; entity_id: string; detail: string; created_at: string }
export interface EmailEvent {
  id: string; recipient: string; subject: string; status: string; attempts: number; created_at: string
}
export interface ChartDatum { name: string; value: number }
export interface Dashboard {
  metrics: Record<string, number>
  profile?: Student | Company; trend?: ChartDatum[]; stages?: ChartDatum[]; company_placements?: ChartDatum[]
  department_placements?: ChartDatum[]; applications?: Application[]; interviews: Interview[]
  recommended?: Job[]; jobs?: Job[]; students?: { id: string; name: string; approval: Approval; created_at: string }[]
  company_registrations?: Dashboard['students']; placements?: Placement[]
  notifications?: Notice[]; activity?: Audit[]
}

