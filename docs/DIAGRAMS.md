# Workflow and UML diagrams

## 1. Student profile creation activity

```mermaid
flowchart TD
  A([Start]) --> B{Invitation or registration?}
  B -->|Invitation| C[Open one-time link and choose password]
  B -->|Registration| D[Submit name, student ID and credentials]
  C --> E[Sign in]
  D --> E
  E --> F[Edit personal, academic and professional details]
  F --> G[Add skills, projects, certifications and files]
  G --> H[Back end validates and saves profile]
  H --> I{Mandatory fields complete?}
  I -->|No| F
  I -->|Yes| J[Profile can be evaluated against an opening]
  J --> K([End])
```

## 2. Student job application activity

```mermaid
flowchart TD
  A([Start]) --> B[Open published job]
  B --> C{Opt out of this job?}
  C -->|Yes| D[Record job opt-out]
  C -->|No| E[Request application]
  E --> F{Open before deadline?}
  F -->|No| X[Explain closure]
  F -->|Yes| G{Approved, participating and eligible?}
  G -->|No| Y[Explain missing or unmet criteria]
  G -->|Yes| H{Duplicate application or opt-out?}
  H -->|Yes| Z[Return application conflict]
  H -->|No| I[Create application and history]
  I --> J[Queue notices for student, placement cell and company]
  D --> K([End])
  X --> K
  Y --> K
  Z --> K
  J --> K
```

## 3. Student selection activity

```mermaid
flowchart TD
  A([Start]) --> B[Placement officer opens active application]
  B --> C[Review application and interview rounds]
  C --> D[Confirm selection and optional comment]
  D --> E[Authorize and lock the application]
  E --> F[Record Selected status and timeline entry]
  F --> G[Cancel any pending interview rounds]
  G --> H[Create unique placement offer and notifications]
  H --> I[Commit and show offer in placement history]
  I --> J([End])
```

## 4. Student rejection activity

```mermaid
flowchart TD
  A([Start]) --> B[Officer or owning recruiter reviews active application]
  B --> C[Choose Rejected and enter candidate-facing note]
  C --> D[Verify permission and current stage]
  D --> E[Record rejection and timestamp]
  E --> F[Cancel scheduled or rescheduled rounds]
  F --> G[Notify the student and company]
  G --> H[Show rejection in application history]
  H --> I([End])
```

## 5. Placement officer activity

```mermaid
flowchart TD
  A[Sign in] --> B[Placement dashboard]
  B --> C[Approve or reject registrations]
  B --> D[Add companies and record visits]
  B --> E[Review and publish job requirements]
  B --> F[Review applicants and schedule interviews]
  B --> G[Confirm selections and manage offers]
  B --> H[Send notifications and export reports]
  C --> I[Audit significant changes]
  D --> I
  E --> I
  F --> I
  G --> I
  H --> I
```

## 6. Company workflow

```mermaid
flowchart TD
  A[Recruiter registers] --> B{Placement cell approves?}
  B -->|Rejected| C[Status appears in recruiter workspace]
  B -->|Approved| D[Recruiter submits requirement and criteria]
  D --> E{Placement cell approves requirement?}
  E -->|Rejected| F[Edit and resubmit]
  F --> D
  E -->|Approved| G[Placement cell publishes opening]
  G --> H[Review applicants and permitted resumes]
  H --> I[Shortlist, leave notes and schedule rounds]
  I --> J[Track selections and hiring history]
  J --> K[Repost a future opportunity with a new deadline]
  K --> D
```

## 7. Job application sequence

```mermaid
sequenceDiagram
  actor S as Student
  participant U as React
  participant A as FastAPI
  participant P as PostgreSQL
  participant W as Email worker
  S->>U: Apply for job
  U->>A: POST /api/jobs/{id}/apply with JWT
  A->>P: Validate session and lock job and student
  A->>A: Evaluate eligibility and deadline
  alt Application permitted
    A->>P: Commit application, history, audit, notifications and email events
    A-->>U: 201 with application
    U-->>S: Show application timeline
    W->>P: Process queued email events
  else Application blocked
    A-->>U: Validation or workflow error with reason
    U-->>S: Show reason
  end
```

## 8. Overall system flow

```mermaid
flowchart LR
  S[Student registers] --> A[Officer reviews registration]
  C[Company registers] --> B[Officer reviews company]
  B --> J[Recruiter submits job criteria]
  J --> P[Officer approves and publishes]
  A --> E[Eligibility evaluation]
  P --> E
  E --> N[Notify matching students]
  N --> R{Student decision}
  R -->|Opt out| O[Record opt-out]
  R -->|Apply| T[Track stages and interview rounds]
  T --> U{Hiring decision}
  U -->|Rejected or withdrawn| H[Retain application history]
  U -->|Selected by officer| V[Create placement record]
  V --> Z[Dashboard and reports]
  H --> Z
```

## 9. Domain class diagram

```mermaid
classDiagram
  class User {
    email
    role
    approval
  }
  class Student {
    studentCode
    placementEnabled
    optedOut
  }
  class StudentAcademic {
    qualification
    passoutYear
    cgpa
  }
  class Company {
    companyCode
    approval
  }
  class CompanyUser
  class Job {
    position
    deadline
    status
  }
  class JobCriteria
  class Application {
    status
  }
  class ApplicationHistory
  class Interview {
    roundName
    scheduledAt
    status
  }
  class Placement {
    selectionDate
    joiningDate
    status
  }
  class CompanyVisit
  class Notification
  User "1" --> "0..1" Student
  User "1" --> "0..1" CompanyUser
  Company "1" --> "0..*" CompanyUser
  Student "1" --> "0..1" StudentAcademic
  Company "1" --> "0..*" Job
  Company "1" --> "0..*" CompanyVisit
  Job "1" --> "1" JobCriteria
  Job "1" --> "0..*" Application
  Student "1" --> "0..*" Application
  Application "1" --> "0..*" ApplicationHistory
  Application "1" --> "0..*" Interview
  Application "1" --> "0..1" Placement
  User "1" --> "0..*" Notification
```

## 10. Use case diagram

```mermaid
flowchart LR
  S[Student]
  A[Placement officer]
  C[Recruiter]
  subgraph Desk[Placement Desk]
    L([Sign in and read notifications])
    P([Maintain student profile])
    J([Explore and apply for an opening])
    R([Track application and interviews])
    M([Manage students and companies])
    V([Review and publish requirements])
    H([Review applicants and schedule rounds])
    F([Finalize placement and export reports])
    K([Maintain company profile and submit jobs])
    Q([View or maintain authorized visit records])
  end
  S --> L
  S --> P
  S --> J
  S --> R
  A --> L
  A --> M
  A --> V
  A --> H
  A --> F
  A --> Q
  C --> L
  C --> K
  C --> H
  C --> Q
```

## 11. Application state diagram

```mermaid
stateDiagram-v2
  state "Active application" as Active {
    [*] --> Applied
    Applied --> UnderReview
    UnderReview --> Shortlisted
    Shortlisted --> HRContacted
    HRContacted --> InterviewScheduled
    InterviewScheduled --> Round1
    Round1 --> Round2
    Round2 --> FinalInterview
  }
  [*] --> Active: Eligible submission
  Active --> Selected: Placement officer confirms
  Active --> Rejected: Officer or owning recruiter
  Active --> Withdrawn: Student withdraws
  Selected --> [*]
  Rejected --> [*]
  Withdrawn --> [*]
  note right of Active
    Authorized users can advance to later stages.
    Scheduling a round records Interview Scheduled
    when the application is earlier in the pipeline.
  end note
```

