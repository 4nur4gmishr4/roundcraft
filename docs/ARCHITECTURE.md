# Architecture

Roundcraft separates presentation, account state, interview state, storage and model calls. The frontend is a static browser application; the backend owns validation, authorization, permissions and persisted records.

## Components

| Module | Responsibility |
|---|---|
| frontend/src/pages | Routes for account, interview, resume, feedback, analytics and settings |
| frontend/src/store | Account/session state and locally stored UI settings |
| frontend/src/api | HTTP requests, authentication and errors |
| backend/app/auth | Local account authentication and optional Firebase verification |
| backend/app/api | Interview creation, answers and finalization |
| backend/app/resume | PDF/DOCX parsing and resume access |
| backend/app/analytics | Completed interview history and aggregated progress |
| backend/app/services | Model-provider abstraction and fallback |
| backend/app/models, db | Persistence and schema management |

## Interview flow

```mermaid
sequenceDiagram
    actor Candidate
    participant UI as Browser
    participant API as Roundcraft API
    participant Model as Configured AI provider
    participant DB as Database
    Candidate->>UI: Choose interview and consent to provider processing
    UI->>API: POST /api/interview/setup
    API->>Model: Generate practice questions
    Model-->>API: Structured question response
    API->>DB: Save session and questions
    API-->>UI: Session metadata
    UI->>API: GET /api/interview/{sessionId}/questions
    Candidate->>UI: Answer or skip
    UI->>API: POST /api/interview/answer/{questionId}
    API->>DB: Save answer and coaching feedback
    Candidate->>UI: Finish session
    UI->>API: POST /api/interview/{sessionId}/finalize
    API->>DB: Persist completed feedback
    UI->>API: GET /api/interview/{sessionId}/feedback
    API-->>UI: Read saved report
```

Interview state resides on the backend. Resume and feedback data are scoped to their owner. A consented resume upload parses the original file without retaining a new raw upload on disk; extracted text and metadata are stored. A successful replacement replaces prior stored resumes and reviews; a failed parse preserves the existing document. Deletion removes the app-stored resume and legacy revisions but does not delete prior interview answers or provider-side copies. Account deletion removes the stored Roundcraft profile and associated app data; it does not erase an external Firebase identity or any copies retained by model providers. The frontend does not supply trusted user identifiers or scores. A report is read after explicit finalization; a GET request does not silently initiate an AI generation.

## Privacy boundary

Browser → Roundcraft API → configured AI provider. Document upload requires separate consent to server-side parsing and persistence; it does not itself contact a model. Sending extracted resume text, an answer, job description or company request for a model operation requires explicit confirmation. Provider fallback can expose the same input to more than one configured service if earlier providers fail; use only providers approved for the data you process. Free providers may retain or use input/output for product or model improvement. Use anonymized practice content only; automated email, phone, known-account-name and URL redaction is best effort, not anonymization. Resume review sends opaque references instead of original URLs and resolves returned aliases locally. See the relevant provider terms before enabling an integration.

Voice features depend on the browser's Speech APIs and available voices. Some browsers may use online recognition. Text input is always the fallback. Do not present browser speech recognition as a local-only guarantee.

## Operational boundaries

SQLite is suitable for a single instance and development. Use PostgreSQL and a backed-up persistent volume or managed database for a long-lived multi-user deployment. The database records atomic per-user and global daily AI allowance reservations (defaults 50 per account and 500 global); the service returns 429 when a limit is exhausted. Provider concurrency is bounded per process (eight in-flight calls). These are not substitutes for distributed gateway protection, a WAF or a penetration test.

## API overview

All account-owned resources require authenticated access. This table describes the key application routes relative to /api; the generated OpenAPI schema is available on the running local FastAPI service.

| Flow | Route |
|---|---|
| Register, sign in, profile | POST /auth/register, POST /auth/login, GET /auth/me |
| Change profile or delete account data | PUT /auth/update-profile, DELETE /auth/me |
| Upload and manage resume | POST /resume/upload, GET /resume/latest, DELETE /resume/{id} |
| Resume feedback and role comparison | POST /resume/analyze/{id}, POST /resume/match/{id} |
| Create and restore practice | POST /interview/setup, GET /interview/{id}/session |
| Questions and answer | GET /interview/{id}/questions, POST /interview/answer/{questionId} |
| Finish and read report | POST /interview/{id}/finalize, GET /interview/{id}/feedback |
| Company preparation | GET /interview/company/{name} (explicit consent query) |
| Practice progress | GET /analytics/history, /analytics/readiness, /analytics/weaknesses |
| Service readiness | GET /health |

Example requests belong in an isolated test environment. No model, credential, or user data should be sent merely to exercise the health check.
