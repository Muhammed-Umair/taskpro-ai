# TaskPrio AI: Intelligent Academic Task Prioritization & Collaborative Project Management System
**Comprehensive Engineering Project Report & Viva Defense Documentation**

---

## 1. Executive Summary & Abstract

Traditional project management tools (e.g., Jira, Trello, Asana) are engineered primarily for corporate enterprise workflows with fixed sprint structures, billable hours, and complex hierarchy models. When applied to academic institutions - specifically undergraduate capstone projects, research groups, and lab coursework - these tools present significant friction:
1. **Flat Prioritization**: Tasks are treated as static lists without objective urgency-effort-impact balancing or overdue escalation.
2. **Lack of Deliverable & Review Traceability**: Mentors cannot easily inspect tangible proofs of work, review submissions (`in_review`), or hold threaded discussions directly tied to milestone tasks.
3. **Absence of Multi-Group Classroom Control**: Mentors supervising multiple batches need unique join codes, approval queues, and per-group rules controlling whether students can create tasks or only complete assigned work.
4. **Administrative Overhead**: Faculty mentors lack group-isolated velocity metrics and formatted progress documentation for university evaluation panels.

**TaskPrio AI** solves these challenges by combining:
* A **Dynamic Multi-Factor Mathematical Priority Engine** with bounded overdue escalation (`+min(daysOverdue * 0.2, 1.5)`).
* **Google Classroom Multi-Group Workspaces** featuring unique `TP-XXXXXX` join codes, `auto` join vs `approval` queues, and per-group **Student Task Permissions** (`Faculty-Assigned Only` vs `Student Tasks Allowed`).
* An **AI-Powered Task Deconstruct & Evaluation Engine** (Google Gemini 2.5 Flash with an integrated Academic Heuristic Fallback).
* A **Four-Column Tri-Modal Visualization Suite** (Kanban Drag-and-Drop across `To Do`, `In Progress`, `In Review`, and `Completed`, plus Schedule Timeline and Grid) in the **Obsidian & Champagne** theme.
* **Defense-in-Depth Security**: `FACULTY_ACCESS_CODE` registration gating, JWT-verified Socket.io handshakes, authenticated attachment downloads, removal of global unassigned student directories, and group-isolated analytics.
* An **Official Academic Semester Progress Report Generator** with printable institutional headers, student velocity tables, and faculty evaluation signature blocks.

---

## 2. System Architecture & Engineering Design

TaskPrio AI is architected using a decoupled client-server model adhering to RESTful API principles and JWT-authenticated WebSocket channels.

```mermaid
flowchart TD
    subgraph ClientLayer["Frontend Client Layer (React 19 SPA)"]
        UI["Obsidian & Champagne UI\n(#101010 Obsidian, #D4B98C Champagne)"]
        State["Auth Context & Multi-Group State"]
        Views["Tri-Modal View Engine\n(4-Col Kanban DnD | Timeline | Grid)"]
        SocketClient["Socket.io Client\n(JWT Auth Handshake)"]
        Portals["React Portals\n(Modals, Drawers, PDF Report, Select)"]
    end

    subgraph APIGateway["Backend Application Gateway (Node.js / Express)"]
        Security["OWASP Defense: Helmet, Multi-Rate-Limiter, MongoSanitize, XSS-Clean"]
        AuthMiddleware["JWT Authentication, Faculty Access Code & Role Guards"]
        Router["API Routing Engine\n(/auth, /tasks +comments, /dashboard, /team/groups)"]
        SocketServer["Socket.io WebSocket Server\n(JWT Verified io.use + Rooms)"]
        CronEngine["Node-Cron Background Scheduler\n(Hourly Deadlines & Daily Email Digests)"]
        UploadEngine["Protected Upload Vault\n(Extension Allowlist + Auth Download)"]
    end

    subgraph ServiceLayer["External Services & AI Pipeline"]
        GeminiAPI["Google Gemini 2.5 Flash API\n(Milestone Deconstruction & Quality Review)"]
        HeuristicAI["Academic Heuristic Rules Engine\n(Deterministic Offline Fallback)"]
        EmailService["Nodemailer SMTP Dispatcher\n(Automated Deadline Warnings)"]
    end

    subgraph PersistenceLayer["Data Persistence Layer"]
        Mongoose["Mongoose ODM (Schema & Indexes)"]
        RemoteDB["MongoDB Atlas / Remote URI"]
        MemoryDB["Disk-Backed WiredTiger MongoMemoryServer"]
        LocalFS["Authenticated Deliverable Vault (backend/uploads)"]
    end

    UI --> State
    State --> Views
    Views --> SocketClient
    Views --> Portals

    State -->|Axios REST API + Blob Download| Security
    SocketClient <-->|JWT-Verified WebSockets| SocketServer

    Security --> AuthMiddleware
    AuthMiddleware --> Router

    Router --> SocketServer
    Router --> UploadEngine
    Router --> GeminiAPI
    Router --> HeuristicAI
    CronEngine --> SocketServer
    CronEngine --> EmailService

    Router --> Mongoose
    UploadEngine --> LocalFS

    Mongoose -.->|Primary| RemoteDB
    Mongoose -.->|Auto Fallback| MemoryDB
```

---

## 3. Technology Stack Specification

| Tier | Technology | Version | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React.js | 19.2.5 | Component-based dynamic Single Page Application (SPA) |
| **Routing** | React Router DOM | 7.14.1 | Declarative client-side routing and protected manager routes |
| **Client Transport** | Axios | 1.15.0 | Promise-based HTTP client with JWT interceptors & Blob downloads |
| **Real-Time Client** | Socket.io Client | 4.8.1 | JWT-authenticated WebSocket communication for live alerts |
| **Iconography & Styling** | Custom Vector SVGs | N/A | Hand-crafted SVG icons; Obsidian & Champagne theme (`#101010` / `#D4B98C`) |
| **Backend Runtime** | Node.js / Express | 4.18.2 | Asynchronous non-blocking REST API server |
| **Database & ODM** | MongoDB / Mongoose | 8.0.3 | Document-oriented NoSQL database with compound indexes |
| **Zero-Setup Database** | MongoMemoryServer | 11.3.0 | Disk-backed WiredTiger local fallback requiring no manual installation |
| **File Vault** | Multer + Auth Route | 1.4.5 | Extension-allowlisted upload & ownership-verified download endpoint |
| **Scheduler** | Node-Cron | 3.0.3 | Automated hourly overdue checks and daily deadline email digests |
| **Security & Auth** | JWT & BcryptJS | 9.0.2 / 2.4.3 | Token auth, `FACULTY_ACCESS_CODE` gate, SHA-256 password reset & bcrypt |
| **Testing** | Node `--test` Suite | Built-in | Automated integration test suite (`npm test`, 5/5 passing suites) |
| **Artificial Intelligence** | Google Gemini 2.5 Flash | REST API | Task deconstruction, quality scoring, and mentor feedback generation |

---

## 4. Mathematical Model: Priority Scoring Algorithm

In contrast to arbitrary priority flags ("Low/Medium/High"), TaskPrio AI applies an algorithmic priority scoring formula $P(t) \in [1, 10]$ computed dynamically based on three objective parameters:

```mermaid
flowchart LR
    Task["Task Input Parameters"] --> I["Impact: 1 - 10\n(Weight: 40%)"]
    Task --> D["Target Deadline"]
    Task --> E["Effort: 1 - 10\n(Weight: 20%)"]

    D --> U["Dynamic Urgency U(t)\nU = max(10 - daysLeft/3, 1)\n(Weight: 40% + Overdue Boost <= 1.5)"]

    I --> Formula["P = min(10, (Impact*0.4) + (Urgency*0.4) + ((11-Effort)*0.2) + overdueBoost)"]
    U --> Formula
    E --> Formula

    Formula --> Score["Priority Score (1.0 to 10.0)"]
    Score --> Classification{"Score Classification"}

    Classification -->|Score >= 8.0| Critical["CRITICAL (Immediate Action)"]
    Classification -->|6.0 <= Score < 8.0| High["HIGH (Next Scheduled Block)"]
    Classification -->|4.0 <= Score < 6.0| Medium["MEDIUM (Standard Pipeline)"]
    Classification -->|Score < 4.0| Low["LOW (Deferred Backlog)"]
```

### Mathematical Formulation

Given a task $T$:
1. **Impact Factor ($I \in [1, 10]$)**: Assigned by mentor or creator representing academic importance.
2. **Effort Factor ($E \in [1, 10]$)**: Estimated workload required. Tasks with lower effort are weighted higher for immediate completion velocity ($E_{\text{inv}} = 11 - E$).
3. **Urgency Factor ($U(t) \in [1, 10]$)**:
   $$\Delta d = \max\left(0, \frac{\text{Deadline} - t_{\text{now}}}{86400 \times 1000}\right)$$
   $$U(t) = \min\left(10, \max\left(1, 10 - \frac{\Delta d}{3}\right)\right)$$
4. **Final Priority Score ($P(t)$)**:
   $$P(t) = \text{round}\Big( (I \times 0.4) + (U(t) \times 0.4) + ((11 - E) \times 0.2),\; 1 \Big)$$

> [!NOTE]
> When a deadline draws closer, $U(t)$ increases automatically. Even a low-impact task will naturally escalate into high priority as its submission cutoff nears, eliminating neglected deadlines.

---

## 5. Database Schema & Entity Relationships

The relational design within MongoDB enforces referential integrity through Mongoose `ObjectId` population:

```mermaid
erDiagram
    USER ||--o{ TASK : "assignedTo / createdBy"
    USER ||--o{ ALERT : "receives"
    USER ||--o{ ACTIVITY : "performs"
    TEAM ||--|{ USER : "manager / members"
    TASK ||--o{ ALERT : "triggers"
    TASK ||--o{ ACTIVITY : "records"

    USER {
        ObjectId _id PK
        string name
        string email UK
        string password "bcrypt hash"
        string role "faculty_mentor | subject_teacher | team_member"
        string resetPasswordTokenHash
        date resetPasswordExpiresAt
        date createdAt
    }

    TEAM {
        ObjectId _id PK
        string name
        string subject
        string semester
        ObjectId manager FK
        string joinCode "unique TP-XXXXXX"
        boolean joinCodeEnabled
        string joinMode "auto | approval"
        boolean allowStudentTasks
        ObjectId[] members FK
        PendingRequest[] pendingRequests
        date createdAt
    }

    TASK {
        ObjectId _id PK
        string title
        string description
        date deadline
        number effort "1 - 10"
        number impact "1 - 10"
        number priorityScore "1.0 - 10.0"
        string status "todo | in_progress | in_review | done"
        string taskType "group | personal"
        ObjectId team FK
        string assignmentBatchId "UUID bulk link"
        ObjectId assignedTo FK
        ObjectId createdBy FK
        SubTask[] subtasks
        Attachment[] attachments
        Comment[] comments
        FacultyGrade facultyGrade "score / maxScore"
        string submissionNotes
        string mentorNotes
        AIReview aiReview
        date completedAt
    }

    ALERT {
        ObjectId _id PK
        ObjectId task FK
        ObjectId user FK
        string type "overdue | approaching | completed"
        string message
        boolean read
        date createdAt
    }

    ACTIVITY {
        ObjectId _id PK
        ObjectId user FK
        string action
        ObjectId task FK
        ObjectId targetUser FK
        string details
        date createdAt
    }
```

---

## 6. Detailed Module Breakdown & Core Innovations

### 6.1. Tri-Modal Visualization & Classroom Workspaces
* **4-Column Interactive Kanban Board**: Built using native HTML5 drag-and-drop (`draggable`, `onDragStart`, `onDragOver`, `onDrop`). Dragging a milestone card across **To Do**, **In Progress**, **In Review**, and **Completed** executes an optimistic UI update while calling `PUT /api/tasks/:id` and broadcasting over Socket.io.
* **Classroom Multi-Group Workspaces**: Students join faculty groups with `TP-XXXXXX` codes (`auto` join or `approval` queues) and view group badges (`Faculty-Assigned Only` vs `Student Tasks Allowed`). When inside a `Faculty-Assigned Only` group, create-task buttons stay hidden while personal tasks remain creatable outside locked groups.
* **Schedule Timeline & Grid Views**: Partitions tasks into *Overdue*, *Due Today*, *Due This Week*, *Upcoming Later*, and *Completed*, alongside detailed priority cards and a timestamped task Discussion Thread.

### 6.2. Two-Tier AI Pipeline: Gemini 2.5 Flash & Heuristic Engine
* **Deconstruct with AI**: Solves student planning paralysis. Generates 3 to 5 domain-tailored milestones, impact ratings, and effort estimations for any task.
* **API Key Flexibility**: Users can supply their personal Google Gemini API key directly via the frontend settings modal (stored strictly in browser `localStorage` and passed via the `x-gemini-key` header) or through the server's `.env`.
* **Zero-Failure Offline Heuristic Fallback**: If no internet access or API key is available, the built-in Academic Heuristic Rules Engine parses task keywords (*research, develop, thesis, presentation, exam*) and synthesizes realistic academic milestones.
* **AI Deliverable Review & Grading**: Evaluates subtask completion percentages, submission notes, and attached artifacts to output a 1-100 quality score and qualitative mentor recommendations.

### 6.3. Deliverables, Grading & Batch Sync
* Students can attach both **allowlisted raw files** (PDF, DOC, ZIP, images, code) stored inside `backend/uploads/` via Multer and **external links** (GitHub PRs, Docs, Figma). Authenticated downloads (`GET /api/tasks/:id/attachments/:attachmentId/download`) enforce ownership/mentor scope.
* Mentors can record **numeric faculty evaluation grades** (`PUT /api/tasks/:id/grade` storing `score`, `maxScore`, `gradedBy`, `gradedAt`), feeding directly into each student's `Avg Grade` (`avgGradePct`) in Mentor Studio and Semester PDF reports.
* Bulk group assignments store a shared `assignmentBatchId`, letting mentors update deadlines across an entire group batch in one click via `PUT /api/tasks/batch/:batchId`.

### 6.4. Real-Time Collaboration, Password Recovery & Notification Center
* Powered by **JWT-verified Socket.io**: emits targeted events (`task:created`, `task:updated`, `task:reassigned`, `alert:new`) into authenticated user/mentor rooms.
* Self-service password recovery (`POST /api/auth/forgot-password` & `/api/auth/reset-password`) issues 6-character SHA-256 expiring recovery codes delivered over Gmail SMTP (`Nodemailer`).

### 6.5. Official Semester PDF Progress Report Generator
* Accessible from the Manager Dashboard (`/manager`).
* Renders an institutional academic report containing:
  * University Department Header (*Department of Computer Science & Engineering*).
  * Academic Year & Session Metadata.
  * Executive Summary (Total Milestones, Completion Rate, Overdue Rate, Team Velocity).
  * Individual Student Roster Breakdown (Task Counts, Pending Milestones, **Avg Grade (`avgGradePct`)**, Velocity %).
  * Formal Evaluator Assessment Block with signature line, evaluator credentials, and college seal area.
* Formatted with `@media print` CSS rules so clicking **Print / Save as PDF** generates an immaculate white institutional PDF.

---

## 7. Security, Resilience & Zero-Configuration Architecture

```mermaid
flowchart TD
    subgraph ZeroSetup["Zero-Setup Database Architecture"]
        EnvCheck{"process.env.MONGO_URI provided?"}
        EnvCheck -->|Yes| ConnectRemote["Connect to Remote MongoDB Atlas"]
        ConnectRemote -->|Success| ReadyRemote["Database Ready (Remote)"]
        ConnectRemote -->|Network/URI Failure| FallbackMem["Fall Back to Memory Server"]
        EnvCheck -->|No| FallbackMem
        FallbackMem --> Spawn["Spawn mongodb-memory-server\n(Automated Ephemeral DB)"]
        Spawn --> ReadyMem["Database Ready (Zero-Setup Mode)"]
    end

    subgraph SecurityDefense["Enterprise Multi-Layer Defense"]
        Req["Inbound Client Request"] --> Helmet["Helmet (Content Security Policy)"]
        Helmet --> RateLimit["Express Rate Limiting (Brute Force Defense)"]
        RateLimit --> Sanitize["MongoSanitize (NoSQL Injection Defense)"]
        Sanitize --> XSSClean["XSS-Clean (Cross-Site Scripting Scrubbing)"]
        XSSClean --> JWTVerify["JWT Verification (Stateless Bearer Auth)"]
        JWTVerify --> Controller["Secure Controller Logic"]
    end
```

> [!IMPORTANT]
> **Zero-Configuration Portability**: Anyone can clone and run TaskPrio AI without installing MongoDB locally or configuring cloud credentials. If `MONGO_URI` is omitted, `backend/server.js` automatically spins up an in-memory database instance (`mongodb-memory-server`), ensuring the examiner or evaluator can test the application in 1 click via `start-app.bat`.

---

## 8. College Presentation & Viva Defense Q&A

Below are 10 technical questions frequently asked by university examination panels and their definitive engineering answers:

#### Q1: What makes TaskPrio AI different from standard tools like Trello or Jira?
> **Answer**: Jira and Trello treat tasks as static cards sorted manually by human users without objective priority ranking. TaskPrio AI integrates a **dynamic mathematical priority algorithm** that auto-escalates tasks as deadlines approach. Furthermore, TaskPrio AI provides **domain-specific AI milestone deconstruction**, **deliverable proof verification**, and an **official semester PDF progress report generator** specifically designed for college capstone evaluations.

#### Q2: How does the priority scoring algorithm work mathematically?
> **Answer**: It calculates priority $P = (I \times 0.4) + (U(t) \times 0.4) + ((11 - E) \times 0.2)$. Impact ($I$) and Effort ($E$) are rated from 1 to 10. Urgency ($U(t)$) is continuously computed from the days remaining until deadline: $U(t) = \max(1, 10 - \Delta d / 3)$. As the deadline nears, urgency increases, causing the task to escalate into High or Critical status automatically.

#### Q3: What happens if the college environment has no internet access or Gemini API quota?
> **Answer**: The application implements a dual-layer AI architecture. If the Google Gemini 2.5 Flash API is unreachable or no key is provided, the system seamlessly falls back to its deterministic **Academic Heuristic Rules Engine**. This parses academic keywords and breaks the milestone into proven university project subtasks with calculated effort and impact ratings - ensuring zero downtime.

#### Q4: How is real-time synchronization achieved without polling?
> **Answer**: We utilize **Socket.io** with Bearer JWT verification in the `io.use()` handshake before joining `user_${userId}` (and `mentors`) rooms. When a mentor creates, edits, or reassigns a task, or a student moves a task to `in_review`, the backend emits targeted socket events (`task:created`, `task:updated`, `task:reassigned`, `alert:new`) without unauthenticated eavesdropping.

#### Q5: How do you prevent NoSQL injection, unauthorized access, and account lockout?
> **Answer**: The backend implements defense-in-depth:
> 1. `express-mongo-sanitize` scrubs prohibited characters (`$`, `.`) from `req.body`, `req.query`, and `req.params`.
> 2. `helmet` configures secure HTTP headers; `JWT_SECRET` fails fast in production startup if missing.
> 3. Multi-tier `express-rate-limit` throttles login, registration, password reset, join code, and email lookup routes.
> 4. Both legacy global student listing routes (`/api/team/available` and `/api/auth/members`) were removed (`404`), and `Forgot password?` provides SHA-256 expiring recovery codes via Gmail SMTP.

#### Q6: Why did you use React Portals for the Profile and Report modals?
> **Answer**: Under the W3C CSS specification, applying `backdrop-filter: blur(...)` to an ancestor element (like our sticky navigation header) creates a new containing block for all `position: fixed` descendants. Rendering a fixed modal directly inside the header causes it to be constrained inside the 60px navbar boundary. By using `createPortal(modalJSX, document.body)`, the modal is teleported directly to `document.body`, guaranteeing full-viewport coverage and isolation.

#### Q7: How are file attachments and deliverables protected and handled?
> **Answer**: We utilize `multer` with a disk storage engine and strict extension allowlisting (`ALLOWED_EXTENSIONS`) inside `backend/uploads/`. Public `express.static('/uploads')` directory access was removed; deliverables are served exclusively through `GET /api/tasks/:id/attachments/:attachmentId/download` after verifying JWT identity and task ownership/mentor scope, with the React client downloading files securely as authenticated Blobs.

#### Q8: How does the system handle database setup and multi-group isolation?
> **Answer**: In `backend/server.js`, if no `MONGO_URI` is present in `.env`, the server boots a disk-backed local WiredTiger instance via `mongodb-memory-server` under `backend/data/db/` and seeds two sample Classroom groups. Each faculty mentor's groups (`Team` collection), dashboard metrics, and reports are isolated strictly to groups they own, and the legacy global `/api/team/available` directory endpoint was removed to prevent cross-tenant student email scraping.

#### Q9: What is the role-based access control (RBAC) structure?
> **Answer**: The system defines three roles:
> 1. `team_member`: Can manage their own tasks, check off subtasks, upload deliverables, and view personal velocity.
> 2. `faculty_mentor`: Can access the Manager Dashboard (`/manager`), create/manage teams, assign and reassign milestones to students, view real-time audit trails, export CSV data, and generate the Semester PDF Report.
> 3. `subject_teacher`: Holds full mentor privileges with cross-team evaluation authority.

#### Q10: How is Team Velocity calculated?
> **Answer**: Personal and team velocity is defined as the milestone completion ratio:
> $$\text{Velocity} = \left(\frac{\text{Completed Tasks}}{\text{Total Assigned Tasks}}\right) \times 100\%$$
> This metric is dynamically aggregated across active workloads and presented in the manager workload table and semester report.

---

## 9. Conclusion & Future Enhancements

TaskPrio AI modernizes academic project management by uniting mathematical prioritization, generative AI planning, real-time collaboration, and formal evaluation reporting into a single cohesive platform. 

### Planned Future Roadmap
1. **GitHub Webhook Integration**: Auto-complete subtasks when specific git commits or PRs are merged.
2. **Automated Plagiarism & Deliverable Verification**: Scan submitted PDF/code deliverables using similarity models.
3. **Mobile Progressive Web App (PWA)**: Offline caching with background service workers for mobile access.
