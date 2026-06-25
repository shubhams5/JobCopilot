# JobCopilot

JobCopilot is a monorepo for tracking job applications, managing recruiter relationships, generating AI-assisted content, scheduling follow-ups, sending templated outreach emails, and capturing job postings from the browser.

## Current Status

- `apps/web` contains the active Next.js dashboard UI.
- `apps/api` contains the active NestJS backend API.
- `apps/extension` contains a minimal browser capture extension that posts to the API.
- `packages/dtos` contains shared validation DTOs.
- `packages/types` and `packages/utils` are scaffolds only.

## Monorepo Structure

- `apps/web`: Next.js dashboard
- `apps/api`: NestJS API with TypeORM, BullMQ, email delivery, and AI endpoints
- `apps/extension`: minimal browser extension for capturing job postings into JobCopilot
- `packages/dtos`: shared DTO package
- `packages/types`: shared type package scaffold
- `packages/utils`: shared utility package scaffold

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

## Stack

- Frontend: Next.js 16, React 19, Tailwind, shadcn-style UI, TanStack Query
- Backend: NestJS 11, TypeORM, PostgreSQL, BullMQ, Redis, Nodemailer, Ollama or OpenAI
- Browser extension: Chrome Manifest V3, plain HTML/CSS/JavaScript
- Workspace: pnpm workspaces, Turborepo, TypeScript

## Requirements

- Node.js 20+
- pnpm 8+
- PostgreSQL available on `127.0.0.1:5433`
- Redis available on `127.0.0.1:6379`
- Ollama available on `127.0.0.1:11434`, or OpenAI credentials for hosted AI

## Environment

The API reads configuration from `apps/api/.env`.

Required runtime variables:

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

Optional runtime variables:

- `OLLAMA_BASE_URL`
- `OLLAMA_MODEL`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `FOLLOWUPS_AUTOMATION_ENABLED`
- `FOLLOWUP_QUEUE_ATTEMPTS`
- `FOLLOWUP_QUEUE_BACKOFF_MS`

## Local Infrastructure

This repository includes Docker Compose services for local backend development:

```bash
docker compose up -d
```

Published ports:

- PostgreSQL: `5433`
- Redis: `6379`
- Ollama: `11434`

## Install

```bash
pnpm install
```

## Run In Development

Start both apps from the workspace root:

```bash
pnpm dev
```

This runs:

- Web UI at `http://localhost:3000`
- API at `http://localhost:3001`

The browser extension is loaded directly by the browser:

1. Open your Chromium-based browser extensions page.
2. Enable developer mode.
3. Choose `Load unpacked`.
4. Select the `apps/extension` folder.

## Build

Build everything:

```bash
pnpm build
```

Build individual workspaces:

```bash
pnpm --filter api build
pnpm --filter web build
pnpm --filter @jobcopilot/dtos build
```

## Useful Commands

```bash
docker compose up -d
pnpm --filter api dev
pnpm --filter web dev
pnpm --filter api test
pnpm --filter api test:e2e
```

## Notes

- The browser extension is a starter capture flow and not yet a full production browser workflow.
- The extension posts to `/applications` on the configured API base URL.
- Follow-up automation requires Redis to be running.
- AI defaults to local Ollama. OpenAI is optional and only needed when `AI_PROVIDER=openai` or `AI_PROVIDER=auto` falls back to OpenAI.

## License

MIT
