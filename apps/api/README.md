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
- A local Ollama server and/or `GROQ_API_KEY` (recommended) / `OPENROUTER_API_KEY` / `OPENAI_API_KEY` for AI features

## Main Modules

- `modules/applications`: application CRUD
- `modules/recruiter`: recruiter CRUD
- `modules/email-templates`: template CRUD and manual sending
- `modules/followups`: follow-up scheduling and status management
- `modules/recruiter-responses`: manual recruiter response capture and review
- `modules/next-actions`: deterministic next-action suggestions from pipeline signals
- `modules/apply-sessions`: app-triggered LinkedIn/Naukri apply sessions
- `modules/candidate-memory`: single source of truth for candidate context, skills, resume text/file ID, and reusable screening answers
- `modules/jd-analysis`: structured job-description extract/analyze with fit scoring against Candidate Memory
- `modules/email`: shared delivery and sent-email persistence
- `modules/ai`: provider-based generation with OpenRouter default, then Ollama, then OpenAI

## AI Provider Configuration

The API supports these values for `AI_PROVIDER`:

- `groq`: use Groq only (recommended when `GROQ_API_KEY` is set; default if the key is present and `AI_PROVIDER` is unset)
- `openrouter`: use OpenRouter only
- `ollama`: use the local Ollama server only
- `openai`: use OpenAI only
- `auto`: try **Groq → OpenRouter → Ollama → OpenAI**

Env vars:

```env
AI_PROVIDER=groq
GROQ_API_KEY=
GROQ_DEFAULT_MODEL=openai/gpt-oss-20b
GROQ_REASONING_MODEL=openai/gpt-oss-120b
# GROQ_BASE_URL=https://api.groq.com/openai/v1

# Fallback providers (optional)
# OPENROUTER_API_KEY=sk-or-...
# OPENROUTER_MODEL=openai/gpt-4o-mini
# OPENROUTER_BASE_URL=https://openrouter.ai/api/v1

OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:7b-instruct

# OPENAI_API_KEY=
# OPENAI_MODEL=gpt-4.1-mini
```

Model routing (centralized in `AiService`):

- **Fast** (`GROQ_DEFAULT_MODEL`, default `openai/gpt-oss-20b`): emails, summaries, form field mapping, cover letters
- **Reasoning** (`GROQ_REASONING_MODEL`, default `openai/gpt-oss-120b`): JD analysis / resume comparison

Never put `GROQ_API_KEY` in the web app or browser extension — it stays server-side only.

Recommended local Ollama fallback:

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

Job discovery ingests job-alert emails via IMAP (`imapflow`) and fetches public Greenhouse (`boards-api.greenhouse.io`) and Lever (`api.lever.co`) ATS boards — without Playwright scraping.

Endpoints:

- `GET /job-leads/sources/status` — inspect configured IMAP/ATS sources and polling status
- `POST /job-leads/fetch-now` — trigger immediate ingestion across IMAP alerts and configured ATS boards
- `POST /job-leads/rank` — run deterministic rule filters (word-boundary/alias skill matching) + optional top-N LLM re-ranking

Environment variables (see root `.env.example`):

- `JOB_ALERT_IMAP_HOST`, `JOB_ALERT_IMAP_PORT`, `JOB_ALERT_IMAP_TLS`, `JOB_ALERT_IMAP_USER`, `JOB_ALERT_IMAP_PASS`, `JOB_ALERT_IMAP_MAILBOX`
- `GREENHOUSE_BOARD_TOKENS` (comma-separated board tokens)
- `LEVER_COMPANY_SLUGS` (comma-separated company slugs)
- `JOB_DISCOVERY_POLL_ENABLED=true` to enable hourly `@Cron` polling

## Application Form Automation

Browser-based form filling is opt-in and assistive only. LinkedIn and Naukri applications are not automated here: use the Chrome extension, which runs in the user's logged-in browser, reviews answers, fills fields, and never clicks final submit. Playwright does not load stored LinkedIn or Naukri sessions for application login, navigation, or submission. Discovery workflows can still use Playwright. Other portals can be filled only when `APPLICATION_AUTOMATION_ENABLED=true`, and final submit stays manual.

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

Job application filling for LinkedIn and Naukri belongs to the Chrome extension. Playwright apply sessions must not log into those sites, open their apply forms, or click submit. `POST /apply-sessions/:id/submit` rejects LinkedIn and Naukri and points back to the extension. Discovery of job listings can still run in Playwright. Other portals pause in **Manual Review** before any submit, and LinkedIn/Naukri final submit is never automated.

### Enable and authenticate

Set these variables before calling `POST /apply-sessions` or using the dashboard Apply Sessions widget:

- `APPLY_SESSIONS_ENABLED=true`
- `APPLY_SESSIONS_HEADLESS=false` so you can see login/search failures and review fills
- `APPLY_SESSIONS_STORAGE_STATE_PATH=/path/to/storage-state.json` (shared fallback)
- `APPLY_SESSIONS_LINKEDIN_STORAGE_STATE_PATH` — preferred for LinkedIn (separate cookies)
- `APPLY_SESSIONS_NAUKRI_STORAGE_STATE_PATH` — preferred for Naukri (separate cookies)

Do not use a stored LinkedIn or Naukri session to apply. Storage-state files are only for permitted discovery (for example Recommended Jobs). Application login, navigation, and submission for those sites stay in the extension.

Create storage-state while logged in:

```bash
corepack pnpm --filter api exec playwright codegen https://www.naukri.com --save-storage=./storage-state.naukri.json
corepack pnpm --filter api exec playwright codegen https://www.linkedin.com --save-storage=./storage-state.linkedin.json
```

Then in `apps/api/.env`:

```env
APPLY_SESSIONS_ENABLED=true
APPLY_SESSIONS_HEADLESS=false
APPLY_SESSIONS_NAUKRI_STORAGE_STATE_PATH=D:\Projects\JobCopilot\storage-state.naukri.json
APPLY_SESSIONS_LINKEDIN_STORAGE_STATE_PATH=D:\Projects\JobCopilot\storage-state.linkedin.json
```

Optional tuning:

- `APPLY_SESSIONS_SCREENSHOT_DIR`
- `APPLY_SESSIONS_NAVIGATION_TIMEOUT_MS`
- `APPLY_SESSIONS_NETWORK_IDLE_TIMEOUT_MS`
- `APPLY_SESSIONS_FILL_TIMEOUT_MS`
- `APPLY_SESSIONS_JOB_DELAY_MS`
- `APPLY_SESSIONS_SLOW_MO_MS`
- `APPLY_SESSIONS_KEEP_OPEN_MS` (default `8000`) — keeps the browser open briefly after Failed/Paused when headless is false, so you can see login walls
- `APPLY_SESSIONS_BROWSER_CHANNEL=chrome` (default on Windows/macOS) — use installed Chrome instead of Chromium (helps LinkedIn)
- `APPLY_SESSIONS_USE_CHROMIUM=true` — force bundled Chromium
- `APPLY_SESSIONS_LOCALE` / `APPLY_SESSIONS_TIMEZONE` (defaults `en-IN` / `Asia/Kolkata`)

#### LinkedIn session tips

LinkedIn aggressively invalidates automation cookies. If the first run briefly shows you as logged in then kicks you out, the storage-state is already dead for the next run — **re-export it**:

1. Keep `APPLY_SESSIONS_HEADLESS=false`
2. Prefer system Chrome (default channel)
3. Re-run codegen, log in, browse `/feed` once, then close
4. Do not share one storage-state file across machines/users

#### Naukri recommended tips

If Recommended opens but the session finds 0 jobs, check session logs for `cardCount` / `apiHits` and any screenshot under `automation-artifacts/apply-sessions`. Try **search** mode with a query as a control. The engine also falls back from recommended → search automatically when recommended returns empty.

Recommended discovery cycles **Applies / Profile / Preferences / You might like**. Logs should show per-tab lines like `Recommended tab Profile: apiDelta=…`. Apply switches back to the tab that owns each queued card (`naukriCluster=…` on the item).

Naukri only allows selecting **5 jobs per Apply click**. Sessions with `limit > 5` apply in batches of 5 until the queue is exhausted.

**Relevance vs Naukri Mode:** Relevance (`fit_score` / `search_only`) only controls filtering after discovery. **Naukri Mode** chooses the page: `recommended` opens Recommended jobs; `search` runs keyword search from Search Queries.

#### Browser extension API

Set `JOBCOPILOT_EXTENSION_TOKEN` (required for `/extension/*`). Clients send `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/extension/health` | Token + connectivity check |
| `POST` | `/extension/analyze` | JD analyze + fit |
| `POST` | `/extension/fit-score` | Fit score vs Candidate Memory |
| `POST` | `/extension/summarize` | Short job summary |
| `POST` | `/extension/map-fields` | Map `NormalizedField[]` → answers |
| `POST` | `/extension/assist-sessions` | Create `executionMode: extension` session |
| `POST` | `/extension/assist-sessions/:id/fields` | Ingest detected fields + suggestions |
| `GET` | `/extension/assist-sessions/:id` | Assist progress |
| `POST` | `/extension/assist-sessions/:id/confirm-fill` | User confirmed answers (no ATS submit) |
| `POST` | `/extension/save-job` | Create job lead |
| `POST` | `/extension/track` | Create application |

See [`apps/extension/README.md`](../extension/README.md).

#### Naukri search tips

Search builds live SEO URLs (`…-jobs-in-pune?k=…&l=pune&experience=N`) and waits for `jobapi/v3/search`. Experience years come from Candidate Memory `totalExperienceMonths` (e.g. 72 months → `experience=5`).

Smoke checks after restarting the API from this repo:

1. **Search:** `naukriMode=search`, one query (role or skills), location Pune → logs include `Search API listings=` / `jobapi/v3/search` and a non-empty pool.
2. **Recommended:** logs open all four tabs with deltas; Profile/Preferences jobs can queue and apply without “title/company mismatch” caused by Applies-only selection.

### Modes and endpoints

| Mode        | Use                                                             |
| ----------- | --------------------------------------------------------------- |
| `discovery` | LinkedIn/Naukri search (default for those sources)              |
| `direct`    | Single `jobUrl` — custom / Greenhouse / Lever / Workday / Ashby |

| Method   | Path                         | Purpose                                                     |
| -------- | ---------------------------- | ----------------------------------------------------------- |
| `POST`   | `/apply-sessions`            | Create (discovery or direct)                                |
| `GET`    | `/apply-sessions/:id/events` | **SSE** live progress                                       |
| `PATCH`  | `/apply-sessions/:id/review` | Edit answers / cover letter / resume while `AwaitingReview` |
| `POST`   | `/apply-sessions/:id/submit` | Fill mapped answers and click submit                        |
| `POST`   | `/apply-sessions/:id/resume` | Legacy screening pause (`PausedForQuestions`)               |
| `POST`   | `/apply-sessions/:id/cancel` | Cancel                                                      |
| `DELETE` | `/apply-sessions/:id`        | Remove                                                      |

Direct example:

```json
{
  "source": "custom",
  "mode": "direct",
  "jobUrl": "https://boards.greenhouse.io/example/jobs/123",
  "jobTitle": "Backend Engineer",
  "companyName": "Acme",
  "requireCoverLetter": true,
  "resumePath": "C:\\\\path\\\\to\\\\resume.pdf"
}
```

Flow: detect form → map fields (lexicon + screening answers + AI) → `AwaitingReview` → user reviews → `POST .../submit`.

Naukri `recommended` **bulk apply** remains an exception (no per-field review when bulk succeeds).

#### Create a logged-in storage-state (required for Naukri/LinkedIn)

Without a valid storage-state, Naukri/LinkedIn open as a guest, find zero jobs (or a login form), and the session is marked **Failed** (not Completed).

```bash
# From repo root — use the api workspace Playwright binary
corepack pnpm --filter api exec playwright codegen https://www.naukri.com --save-storage=./storage-state.naukri.json
```

1. In the opened browser, log in to Naukri (or LinkedIn) manually.
2. Confirm you can see recommended jobs / search results while still logged in.
3. Close the codegen window so the storage file is written.
4. Point `APPLY_SESSIONS_STORAGE_STATE_PATH` at that JSON file and restart the API.

Repeat with a LinkedIn URL if you use LinkedIn Easy Apply.

### Multiple search queries

Pass either:

- `query` — single string (still supported), or
- `queries` — string array

You can also put multiple values in one string separated by commas or newlines; the API normalizes them.

Priority:

1. Request `queries` / `query` (if any)
2. Else Candidate Memory `preferredRoles`

Each query is searched separately. Listings are de-duplicated by URL, then capped by `limit`.

Example:

```json
{
  "source": "naukri",
  "naukriMode": "search",
  "queries": ["Backend Engineer", "Node.js Developer", "NestJS"],
  "location": "Bengaluru",
  "limit": 10,
  "relevanceMode": "search_only",
  "profile": {
    "fullName": "Your Name",
    "email": "you@example.com"
  }
}
```

Dashboard: use the **Search Queries** textarea — one query per line (or comma-separated).

### Skills and fit scoring

Skills live in Candidate Memory and feed fit scoring:

- required skills: `backendSkills`, `frontendSkills`, `databaseSkills`, `cloudSkills`, `devopsSkills`
- preferred skills: `aiSkills`

Update with `PATCH /candidate-memory`.

When starting an apply session with `relevanceMode: "fit_score"`:

1. Explicit `fitCriteria` on the request wins
2. Else Candidate Memory-derived defaults are used (`requiredSkills` from skill buckets, `preferredSkills` from `aiSkills`, and `targetRoles` from `preferredRoles`)

Example Candidate Memory patch payload:

```json
{
  "fullName": "Your Name",
  "email": "you@example.com",
  "backendSkills": ["TypeScript", "NestJS", "PostgreSQL"],
  "aiSkills": ["Redis", "GraphQL"],
  "preferredRoles": ["Backend Engineer", "Node.js Developer"],
  "preferredLocations": ["Bengaluru"]
}
```

Example session with fit gate:

```json
{
  "source": "linkedin",
  "queries": ["Backend Engineer", "Platform Engineer"],
  "location": "Bengaluru",
  "limit": 5,
  "relevanceMode": "fit_score",
  "minFitScore": 70,
  "fitCriteria": {
    "targetRoles": ["Backend Engineer"],
    "requiredSkills": ["TypeScript", "NestJS"],
    "preferredSkills": ["PostgreSQL", "Redis"]
  }
}
```

### Status semantics (login / empty results)

| Outcome                          | Status      | Notes                                             |
| -------------------------------- | ----------- | ------------------------------------------------- |
| Login wall / guest session       | `Failed`    | `errorMessage` explains storage-state requirement |
| Zero listings discovered         | `Failed`    | Not marked Completed                              |
| Jobs processed (applied/skipped) | `Completed` | Normal finish                                     |
| Screening questions unanswered   | `Paused`    | Resume from dashboard                             |
| User cancelled                   | `Cancelled` | —                                                 |

### Delete sessions

- `DELETE /apply-sessions/:id` removes the session and its items from history
- Dashboard **Remove** button on finished/paused/failed/cancelled sessions

Other endpoints:

- `POST /apply-sessions`
- `GET /apply-sessions`
- `GET /apply-sessions/:id`
- `POST /apply-sessions/:id/resume`
- `POST /apply-sessions/:id/cancel`

Example start payload (single query still works):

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

For Naukri recommended bulk, use `"source": "naukri"` and `"naukriMode": "recommended"` (queries optional).
Use `"relevanceMode": "fit_score"` with `fitCriteria` and `minFitScore` to gate applies by fit score.

## Candidate Memory

Candidate Memory is the active source for AI and apply-session defaults.

Primary endpoints:

- `GET /candidate-memory`
- `PUT /candidate-memory`
- `PATCH /candidate-memory`
- `POST /candidate-memory/import-resume`
- `POST /candidate-memory/screening-answer`

Compatibility endpoints still exist for legacy clients:

- `GET /candidate-profile`
- `PUT /candidate-profile`

The Apply Sessions dashboard saves contact data, skill buckets, preferred roles, resume file ID/path reference, and screening answers into Candidate Memory. When starting an apply session, omitted profile fields are filled from Candidate Memory. `fullName` and `email` are still required after merge.

Example Candidate Memory payload:

```json
{
  "fullName": "Your Name",
  "email": "you@example.com",
  "phone": "+919999999999",
  "resumeFileId": "C:\\\\path\\\\to\\\\resume.pdf",
  "backendSkills": ["TypeScript", "NestJS"],
  "aiSkills": ["Redis"],
  "screeningAnswers": {
    "notice period": "30 days",
    "expected ctc": "25 LPA"
  },
  "preferredRoles": ["Backend Engineer", "Node.js Developer"],
  "preferredLocations": ["Bengaluru"]
}
```

## JD Analysis

Structured job-description extraction and fit analysis against Candidate Memory.

Endpoints:

- `POST /jd-analysis/extract` — structured fields only (no fitScore / recommendation)
- `POST /jd-analysis/analyze` — full analysis including fitScore, missingSkills, strengths, recommendation (`Apply` | `Maybe` | `Skip`)
- `GET /jd-analysis/:id` — fetch a persisted analysis

Both `extract` and `analyze` persist to Postgres. AI JSON is validated before save.

Request body:

```json
{
  "jobTitle": "Backend Engineer",
  "companyName": "Acme",
  "jobDescription": "We need a NestJS engineer with TypeScript...",
  "source": "LinkedIn"
}
```

`source` must be one of: `LinkedIn`, `Naukri`, `Company Portal`.

Response includes `structured` (validated JSON) and `humanReadableSummary` (text), plus `provider` (which AI backend answered).
