# JobCopilot

JobCopilot is a monorepo for tracking job applications, managing recruiter relationships, generating AI-assisted content, scheduling follow-ups, sending templated outreach emails, capturing job postings from the browser, and running a local job-automation workflow.

## Fresh Machine Setup

Use this section if you cloned the repo onto a new laptop with only Node.js installed.

### 1. Install system prerequisites

| Tool                 | Required for                            | Install                                                                               |
| -------------------- | --------------------------------------- | ------------------------------------------------------------------------------------- |
| **Node.js 20+**      | All apps and packages                   | [nodejs.org](https://nodejs.org/)                                                     |
| **pnpm 8+**          | Workspace install and scripts           | `corepack enable` then `corepack prepare pnpm@8.15.5 --activate`                      |
| **Git**              | Clone and version control               | [git-scm.com](https://git-scm.com/)                                                   |
| **Docker Desktop**   | PostgreSQL, Redis, and Ollama locally   | [docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop/) |
| **Chromium browser** | Dashboard testing and browser extension | Chrome, Edge, Brave, or another Chromium-based browser                                |

Optional, depending on which features you use:

| Tool                    | Required for                           | Install                          |
| ----------------------- | -------------------------------------- | -------------------------------- |
| **Playwright browsers** | Job discovery and form automation APIs | Installed in step 6 below        |
| **Gmail app password**  | Sending follow-up and template emails  | Google Account security settings |
| **Groq API key**        | Recommended hosted AI                      | [console.groq.com](https://console.groq.com/) keys |
| **OpenRouter API key**  | Optional hosted AI fallback                | [openrouter.ai](https://openrouter.ai/) keys |
| **OpenAI API key**      | Last AI fallback                           | Only if using `AI_PROVIDER=openai` or auto fallback |
| **Ollama**              | Local AI fallback                          | Docker Compose `ollama` service             |

You do **not** need to install PostgreSQL, Redis, or Ollama directly on the host if you use the included Docker Compose stack.

### 2. Clone and install workspace packages

```bash
git clone <your-repo-url> JobCopilot
cd JobCopilot

corepack enable
corepack prepare pnpm@8.15.5 --activate
corepack pnpm install
```

This installs the monorepo workspaces:

| Path             | Package            | Purpose                      |
| ---------------- | ------------------ | ---------------------------- |
| `apps/api`       | `api`              | NestJS backend API           |
| `apps/web`       | `web`              | Next.js dashboard            |
| `apps/extension` | extension files    | Browser capture extension    |
| `packages/dtos`  | `@jobcopilot/dtos` | Shared validation DTOs       |
| `packages/types` | scaffold           | Shared types placeholder     |
| `packages/utils` | scaffold           | Shared utilities placeholder |

Root tooling also installs **Turborepo** for `pnpm dev` and `pnpm build`.

### 3. Start local infrastructure

From the repo root:

```bash
docker compose up -d
```

This starts:

| Service       | Host port | Container             |
| ------------- | --------- | --------------------- |
| PostgreSQL 15 | `5433`    | `jobcopilot_postgres` |
| Redis 7       | `6379`    | `jobcopilot_redis`    |
| Ollama        | `11434`   | `jobcopilot_ollama`   |

Default database credentials come from `docker-compose.yml`:

- user: `jobcopilot`
- password: `jobcopilotpw`
- database: `jobcopilotdb`

Pull the recommended local AI model once Ollama is running:

```bash
docker exec -it jobcopilot_ollama ollama pull qwen2.5:7b-instruct
```

### 4. Create API environment file

Create `apps/api/.env`:

```env
DB_HOST=127.0.0.1
DB_PORT=5433
DB_USERNAME=jobcopilot
DB_PASSWORD=jobcopilotpw
DB_DATABASE=jobcopilotdb

REDIS_HOST=127.0.0.1
REDIS_PORT=6379

GMAIL_USER=your.email@gmail.com
GMAIL_APP_PASSWORD=your-gmail-app-password

AI_PROVIDER=groq
GROQ_API_KEY=gsk-your-key
GROQ_DEFAULT_MODEL=openai/gpt-oss-20b
GROQ_REASONING_MODEL=openai/gpt-oss-120b
# Optional fallbacks:
# OPENROUTER_API_KEY=sk-or-your-key
# OPENROUTER_MODEL=openai/gpt-4o-mini
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:7b-instruct

FOLLOWUPS_AUTOMATION_ENABLED=true
```

Notes:

- `GMAIL_USER` and `GMAIL_APP_PASSWORD` are required only if you want real email sending.
- Default AI provider is **Groq** when `GROQ_API_KEY` is set. For `AI_PROVIDER=auto`: **Groq → OpenRouter → Ollama → OpenAI**.
- Fast tasks use `GROQ_DEFAULT_MODEL` (20B); JD analysis uses `GROQ_REASONING_MODEL` (120B).
- Never expose `GROQ_API_KEY` to the frontend or browser extension.
- For OpenAI only, set `AI_PROVIDER=openai` and add `OPENAI_API_KEY`.
- For Ollama only, set `AI_PROVIDER=ollama`.
- For OpenRouter only, set `AI_PROVIDER=openrouter` and `OPENROUTER_API_KEY`.
### 5. Run the apps

From the repo root:

```bash
corepack pnpm dev
```

This starts:

- Web dashboard: `http://localhost:3000`
- API: `http://localhost:3001`

Run individually if needed:

```bash
corepack pnpm --filter api dev
corepack pnpm --filter web dev
```

### 6. Optional feature setup

#### Browser extension

1. Build or run the extension (`corepack pnpm --filter extension build` or `dev`).
2. Open your Chromium browser extensions page.
3. Enable developer mode.
4. Choose `Load unpacked`.
5. Select `apps/extension/.output/chrome-mv3`.

The extension expects the API at `http://localhost:3001` by default. The floating widget auto-launches only on supported application pages (or after **Activate JobCopilot on this page**). Generic career sites use optional host permissions. See `apps/extension/README.md` for widget controls and permission behaviour.

#### Job Discovery (IMAP Job Alerts + Public ATS APIs)

Job discovery no longer uses Playwright browser scrapers. Instead, configure IMAP job-alert ingestion and/or public Greenhouse and Lever boards in `apps/api/.env` (see `.env.example`):

```env
JOB_ALERT_IMAP_HOST=imap.gmail.com
JOB_ALERT_IMAP_USER=you@example.com
JOB_ALERT_IMAP_PASS=app-password
GREENHOUSE_BOARD_TOKENS=stripe,figma
LEVER_COMPANY_SLUGS=plaid
JOB_DISCOVERY_POLL_ENABLED=false
```

Trigger a manual fetch from the **Find Jobs** tab or `POST /job-leads/fetch-now`, and rank the queue via `POST /job-leads/rank`.

#### Local API Security

Set `JOBCOPILOT_API_SECRET` in `apps/api/.env` and the matching `NEXT_PUBLIC_API_SECRET` in `apps/web/.env.local` (and in the extension settings). The API binds to `127.0.0.1` and requires `x-jobcopilot-secret` when configured.

See `apps/api/README.md` and `.env.example` for all environment variables.

### 7. Verify the setup

```bash
corepack pnpm --filter @jobcopilot/dtos build
corepack pnpm --filter api test -- --runInBand
corepack pnpm --filter api build
corepack pnpm --filter web build
```

If Docker is running and `apps/api/.env` is configured, open `http://localhost:3000` and confirm the dashboard loads application data from the API.

## What Runs Where

```text
Browser / Extension
        |
        v
apps/web (Next.js, :3000)
        |
        v
apps/api (NestJS, :3001)
   |         |         |
   v         v         v
PostgreSQL  Redis    Ollama/OpenAI
(:5433)    (:6379)   (:11434)
```

## Implemented Features

- Application CRUD with status tracking
- Recruiter CRUD and recruiter linking on applications
- Kanban-style application board and dashboard widgets
- Email template CRUD and manual sending with placeholder rendering
- Follow-up scheduling, cancellation, completion, and send-now actions
- Redis-backed BullMQ follow-up automation with retries
- AI-assisted outreach, follow-up, job summary, and resume review
- Sent-email persistence in the backend
- Browser popup for capturing the current tab into the API
- Job leads, fit scoring, and dashboard review UI
- Opt-in Playwright job discovery for LinkedIn, Indeed, and Naukri
- Chrome extension Assist Apply for LinkedIn, Naukri, Workday, and other career portals
- Opt-in Playwright form filling for non-LinkedIn/non-Naukri fixtures, with no automated final submit on LinkedIn or Naukri
- Automatic follow-up scheduling on application create
- Manual recruiter response tracking
- Deterministic next-action suggestions
- App-triggered LinkedIn/Naukri apply sessions with screening pause and application save
- Candidate Memory as reusable source of profile, skills, resume reference, and screening answers across AI and apply sessions

## Stack

- Frontend: Next.js 16, React 19, Tailwind, shadcn-style UI, TanStack Query
- Backend: NestJS 11, TypeORM, PostgreSQL, BullMQ, Redis, Nodemailer, Ollama or OpenAI, Playwright
- Browser extension: Chrome Manifest V3, plain HTML/CSS/JavaScript
- Workspace: pnpm workspaces, Turborepo, TypeScript

## Monorepo Structure

- `apps/web`: Next.js dashboard
- `apps/api`: NestJS API with TypeORM, BullMQ, email delivery, AI, and automation endpoints
- `apps/extension`: minimal browser extension for capturing job postings into JobCopilot
- `packages/dtos`: shared DTO package
- `packages/types`: shared type package scaffold
- `packages/utils`: shared utility package scaffold
- `docs/`: project plans and documentation

## Environment Reference

The API reads configuration from `apps/api/.env`.

Required for a normal local run:

- `DB_HOST`
- `DB_PORT`
- `DB_USERNAME`
- `DB_PASSWORD`
- `DB_DATABASE`
- `REDIS_HOST`
- `REDIS_PORT`
- `GMAIL_USER`
- `GMAIL_APP_PASSWORD`
- `AI_PROVIDER`

Common optional variables:

- `GROQ_API_KEY`
- `GROQ_DEFAULT_MODEL`
- `GROQ_REASONING_MODEL`
- `GROQ_BASE_URL`
- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`
- `OPENROUTER_BASE_URL`
- `OLLAMA_BASE_URL`
- `OLLAMA_MODEL`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `FOLLOWUPS_AUTOMATION_ENABLED`
- `FOLLOWUP_QUEUE_ATTEMPTS`
- `FOLLOWUP_QUEUE_BACKOFF_MS`
- `JOB_DISCOVERY_AUTOMATION_ENABLED`
- `APPLICATION_AUTOMATION_ENABLED`
- `APPLY_SESSIONS_ENABLED`

Feature-specific automation variables are documented in `apps/api/README.md`.

#### Playwright apply sessions

Required for dashboard-triggered LinkedIn/Naukri apply sessions:

```bash
corepack pnpm --filter api exec playwright install chromium
```

Then set in `apps/api/.env`:

```env
APPLY_SESSIONS_ENABLED=true
APPLY_SESSIONS_HEADLESS=false
APPLY_SESSIONS_STORAGE_STATE_PATH=C:\path\to\storage-state.json
```

**Logged-in session is required.** Without `APPLY_SESSIONS_STORAGE_STATE_PATH`, Naukri/LinkedIn open as a guest, find no jobs, and the session is marked **Failed** (not Completed). Create storage-state once:

```bash
corepack pnpm --filter api exec playwright codegen https://www.naukri.com --save-storage=./storage-state.naukri.json
```

Log in in the opened browser, then close it so the file is saved. Point the env var at that file and restart the API.

Start a session from the **Apply** dashboard tab or `POST /apply-sessions`.

- **Multiple search queries:** send `queries: ["Backend Engineer", "NestJS"]` (or one query per line in the dashboard). Results are de-duplicated by URL.
- **Skills:** save skill buckets in Candidate Memory (Dashboard -> Candidate Memory, or `PATCH /candidate-memory`). Used for fit scoring when `relevanceMode` is `fit_score`.
- **Remove history:** use **Remove** on a session card, or `DELETE /apply-sessions/:id`.

Full details: `apps/api/README.md` (Apply Sessions + Candidate Memory sections).

Use **Save Profile** on that same card to update Candidate Memory with your name, email, skills, preferred roles, resume file ID/path reference, and screening answer bank so you do not re-enter them every run.

## Build

Build everything:

```bash
corepack pnpm build
```

Build individual workspaces:

```bash
corepack pnpm --filter api build
corepack pnpm --filter web build
corepack pnpm --filter @jobcopilot/dtos build
```

## Useful Commands

```bash
docker compose up -d
docker compose ps
docker compose logs -f postgres

corepack pnpm dev
corepack pnpm --filter api dev
corepack pnpm --filter web dev
corepack pnpm --filter api test
corepack pnpm --filter api test:e2e
corepack pnpm --filter api exec playwright install chromium
```

## Minimal vs Full Local Setup

| Goal                                                   | Minimum required                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Run dashboard and API locally                          | Node.js, pnpm, Docker, `apps/api/.env`, `corepack pnpm install`, `docker compose up -d`, `corepack pnpm dev` |
| Schedule automated follow-ups                          | Redis running through Docker                                                                                 |
| Send real emails                                       | Valid `GMAIL_USER` and `GMAIL_APP_PASSWORD`                                                                  |
| Use AI features | `GROQ_API_KEY` (recommended) and/or Ollama / OpenRouter; optional `OPENAI_API_KEY` as last fallback |
| Use browser job discovery / form fill / apply sessions | Playwright Chromium install plus automation env flags                                                        |
| Capture jobs from browser tabs                         | Load `apps/extension` in a Chromium browser                                                                  |

## Notes

- The browser extension is a starter capture flow and not yet a full production browser workflow.
- The extension posts to `/applications` on the configured API base URL.
- Follow-up automation requires Redis to be running.
- AI defaults to OpenRouter. Fallback order for `auto`: OpenRouter → Ollama → OpenAI.
- The API currently uses TypeORM `synchronize: true`, which is convenient for local development but should be replaced with migrations before production use.
- More implementation detail lives in `docs/job-automation-mvp-plan.md` and `apps/api/README.md`.

## License

MIT
