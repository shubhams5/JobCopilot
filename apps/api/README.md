# API

The API is a NestJS service that powers applications, recruiters, email templates, follow-ups, AI endpoints, and automated email delivery.

## Development

From the workspace root:

```bash
pnpm --filter api dev
```

The API runs at `http://localhost:3001`.

## Build

```bash
pnpm --filter api build
```

## Test

```bash
pnpm --filter api test
pnpm --filter api test:e2e
```

## Dependencies

The API expects:

- PostgreSQL on `127.0.0.1:5433`
- Redis on `127.0.0.1:6379`
- Gmail SMTP credentials for email sending
- A local Ollama server for the default AI setup, or an `OPENAI_API_KEY` when using OpenAI

## Main Modules

- `modules/applications`: application CRUD
- `modules/recruiter`: recruiter CRUD
- `modules/email-templates`: template CRUD and manual sending
- `modules/followups`: follow-up scheduling and status management
- `modules/recruiter-responses`: manual recruiter response capture and review
- `modules/next-actions`: deterministic next-action suggestions from pipeline signals
- `modules/apply-sessions`: app-triggered LinkedIn/Naukri apply sessions
- `modules/candidate-profile`: saved candidate profile, answer bank, and apply defaults
- `modules/email`: shared delivery and sent-email persistence
- `modules/ai`: provider-based generation endpoints with Ollama-first local inference

## AI Provider Configuration

The API supports these values for `AI_PROVIDER`:

- `ollama`: use the local Ollama server only
- `openai`: use OpenAI only
- `auto`: try Ollama first, then fall back to OpenAI

Recommended local setup:

```bash
ollama serve
ollama pull qwen2.5:7b-instruct
```

## Automation

Follow-ups are scheduled through BullMQ and processed through Redis-backed delayed jobs with retry handling.

`POST /applications` supports optional automatic follow-up creation:

```json
{
  "company": "Acme",
  "role": "Backend Engineer",
  "status": "Applied",
  "autoFollowup": {
    "templateId": "email-template-uuid",
    "delayDays": 7,
    "recipientEmail": "recruiter@example.com",
    "notes": "Follow up after application."
  }
}
```

Automatic follow-up scheduling requires an email template and either `autoFollowup.recipientEmail` or a linked recruiter with an email address. If `scheduledAt` is omitted, `delayDays` defaults to 7.

## Recruiter Responses

Manual recruiter response capture is available through `POST /recruiter-responses`:

```json
{
  "applicationId": "application-uuid",
  "recruiterId": "recruiter-uuid",
  "sentEmailId": "sent-email-uuid",
  "responseType": "Email",
  "receivedAt": "2026-06-30T10:30:00.000Z",
  "outcome": "Interview scheduled",
  "notes": "Recruiter asked to schedule a technical interview next week."
}
```

`recruiterId` and `sentEmailId` are optional. If `recruiterId` is omitted, the linked application recruiter is used when available.

## Next Actions

Deterministic next-action suggestions are available through:

- `GET /next-actions`
- `GET /next-actions/applications/:applicationId`

Suggestions are derived from application status, scheduled or sent follow-ups, and logged recruiter responses. Each result includes the recommended action, explanation, priority, and source signals.

## Job Discovery

Browser-based job discovery is opt-in because LinkedIn, Indeed, and Naukri can throttle or block automated traffic.

Set these variables locally before calling `POST /job-leads/discover`:

- `JOB_DISCOVERY_AUTOMATION_ENABLED=true`
- `JOB_DISCOVERY_HEADLESS=false` to watch the browser during local testing
- `JOB_DISCOVERY_STORAGE_STATE_PATH=/path/to/storage-state.json` to reuse an authenticated browser session

Optional tuning:

- `JOB_DISCOVERY_NAVIGATION_TIMEOUT_MS`
- `JOB_DISCOVERY_NETWORK_IDLE_TIMEOUT_MS`
- `JOB_DISCOVERY_SOURCE_DELAY_MS`
- `JOB_DISCOVERY_SLOW_MO_MS`

## Application Form Automation

Browser-based form filling is also opt-in and assistive only. It fills known fields, stores an automation run record, captures a screenshot, and leaves the final submit action to the user.

Set these variables locally before calling `POST /application-automation/job-leads/:id/fill`:

- `APPLICATION_AUTOMATION_ENABLED=true`
- `APPLICATION_AUTOMATION_HEADLESS=false` to review the filled form before submitting manually
- `APPLICATION_AUTOMATION_STORAGE_STATE_PATH=/path/to/storage-state.json` to reuse an authenticated browser session

Optional tuning:

- `APPLICATION_AUTOMATION_SCREENSHOT_DIR`
- `APPLICATION_AUTOMATION_NAVIGATION_TIMEOUT_MS`
- `APPLICATION_AUTOMATION_FILL_TIMEOUT_MS`
- `APPLICATION_AUTOMATION_VISIBILITY_TIMEOUT_MS`
- `APPLICATION_AUTOMATION_SLOW_MO_MS`

## Apply Sessions

App-triggered apply sessions open LinkedIn or Naukri from the API, apply to relevant jobs, pause only when screening questions are unanswered, and save applications into JobCopilot.

Set these variables before calling `POST /apply-sessions` or using the dashboard Apply Sessions widget:

- `APPLY_SESSIONS_ENABLED=true`
- `APPLY_SESSIONS_HEADLESS=false` so paused question flows are visible
- `APPLY_SESSIONS_STORAGE_STATE_PATH=/path/to/storage-state.json` (falls back to `APPLICATION_AUTOMATION_STORAGE_STATE_PATH`)

Optional tuning:

- `APPLY_SESSIONS_SCREENSHOT_DIR`
- `APPLY_SESSIONS_NAVIGATION_TIMEOUT_MS`
- `APPLY_SESSIONS_NETWORK_IDLE_TIMEOUT_MS`
- `APPLY_SESSIONS_FILL_TIMEOUT_MS`
- `APPLY_SESSIONS_JOB_DELAY_MS`
- `APPLY_SESSIONS_SLOW_MO_MS`

Example start payload:

```json
{
  "source": "linkedin",
  "query": "Backend Engineer",
  "location": "Bengaluru",
  "limit": 5,
  "relevanceMode": "search_only",
  "profile": {
    "fullName": "Your Name",
    "email": "you@example.com",
    "phone": "+919999999999"
  },
  "answerBank": {
    "notice period": "30 days",
    "expected ctc": "25 LPA"
  }
}
```

For Naukri recommended bulk, use `"source": "naukri"` and `"naukriMode": "recommended"`.
Use `"relevanceMode": "fit_score"` with `fitCriteria` and `minFitScore` to gate applies by fit score.

## Candidate Profile

Save reusable apply details once through:

- `GET /candidate-profile`
- `PUT /candidate-profile`

The Apply Sessions dashboard can save profile fields, answer bank, and default search settings. When starting an apply session, omitted profile fields are filled from the saved profile. `fullName` and `email` are still required after that merge.

Example:

```json
{
  "fullName": "Your Name",
  "email": "you@example.com",
  "phone": "+919999999999",
  "resumePath": "C:\\\\path\\\\to\\\\resume.pdf",
  "answerBank": {
    "notice period": "30 days",
    "expected ctc": "25 LPA"
  },
  "defaultSource": "linkedin",
  "defaultQuery": "Backend Engineer",
  "defaultLocation": "Bengaluru",
  "defaultRelevanceMode": "search_only",
  "defaultLimit": 5
}
```
