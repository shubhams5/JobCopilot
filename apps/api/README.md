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
