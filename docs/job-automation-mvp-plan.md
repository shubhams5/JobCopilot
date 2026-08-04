# Job Automation MVP Plan

## Goal

Extend the restored JobCopilot API and web dashboard into an automation workflow:

1. Agent finds job.
2. JobCopilot checks fit.
3. Agent fills form.
4. JobCopilot stores application.
5. JobCopilot schedules follow-up.
6. JobCopilot tracks recruiter response.
7. JobCopilot suggests next action.

## Current Progress

- [x] Reconcile docs and `pnpm-lock.yaml` after restoring `apps/api` and `apps/web`.
- [x] Verify baseline DTO/API/web builds.
- [x] Add persisted job leads in `apps/api/src/modules/job-discovery`.
- [x] Add deterministic fit scoring in `apps/api/src/modules/fit-scoring`.
- [x] Add web dashboard UI for manual job leads and fit score review.
- [x] Add opt-in job discovery adapters for LinkedIn, Indeed, and Naukri.
- [x] Add Playwright form filling with per-site adapters and confirmation before submit.
- [x] Add automatic follow-up creation after successful application submission.
- [x] Add recruiter response tracking.
- [x] Add deterministic next-action suggestions.
- [x] Add app-triggered apply sessions for LinkedIn and Naukri.

## Architecture Flow

```mermaid
flowchart TD
  JobSource["LinkedIn, Indeed, Naukri"] --> DiscoveryAgent[Discovery Agent]
  DiscoveryAgent --> FitScoring[Fit Scoring]
  FitScoring -->|"qualified"| FormAutomation[Playwright Form Automation]
  FormAutomation --> ExistingApplications[Existing Applications API]
  ExistingApplications --> Database[(PostgreSQL)]
  ExistingApplications --> ExistingFollowups[Existing Follow-up Queue]
  ExistingFollowups --> ResponseTracker[Recruiter Response Tracking]
  ResponseTracker --> NextAction[Next Action Suggestion]
  ExistingWeb[Existing Web Dashboard] --> DiscoveryAgent
  ExistingWeb --> NextAction
```

## Existing Baseline

The repo already includes:

- `apps/api`: NestJS API with applications, recruiters, email templates, sent emails, follow-ups, BullMQ automation, and AI endpoints.
- `apps/web`: Next.js dashboard with application management, Kanban board, recruiter stats, follow-ups, email templates, sent-email history, and AI assistant.
- `apps/extension`: browser capture popup that posts to `POST /applications`.
- `packages/dtos`: shared DTO package.
- `docker-compose.yml`: PostgreSQL, Redis, and Ollama for local development.

## Implementation Plan

### 1. Repository Metadata

Status: Done.

- Updated `README.md`, `.github/copilot-instructions.md`, and `job_copilot_requirements_roadmap.md` after `apps/api` and `apps/web` were restored.
- Regenerated `pnpm-lock.yaml` so it includes root, `apps/api`, `apps/web`, and `packages/dtos`.
- Verified baseline builds for DTO, API, and web.

### 2. Job Leads And Fit Scores

Status: Done.

Added:

- `apps/api/src/modules/job-discovery`
- `apps/api/src/modules/fit-scoring`
- `apps/web/app/widgets/job-leads-overview.tsx`

Capabilities:

- Create a job lead manually.
- Filter job leads by source, status, and search query.
- Score a lead against deterministic criteria.
- Display score breakdowns and matched/missing criteria.
- Create an application from a lead.
- Ignore leads that should not move forward.

### 3. Site Discovery Adapters

Status: Done.

Added source adapters for:

- LinkedIn
- Indeed
- Naukri

Capabilities:

- Keep each site behind a `JobSourceAdapter` interface.
- Expose `POST /job-leads/discover`.
- Use Playwright for browser-driven search result extraction.
- Require `JOB_DISCOVERY_AUTOMATION_ENABLED=true` before external browsing runs.
- Deduplicate through the existing job lead create/update behavior.
- Return per-source discovered/saved counts and errors.

Operational notes:

- Use conservative throttling and explicit user-owned sessions.
- Set `JOB_DISCOVERY_STORAGE_STATE_PATH` to reuse a local authenticated browser state file if needed.
- Site selectors are intentionally isolated because external DOMs change frequently.

### 4. Form Automation

Status: Done.

Added Playwright-backed form filling:

- Use per-site form adapters.
- Fill supported fields from typed Candidate Memory context.
- Pause for user confirmation before final submission.
- Store automation run status and non-secret failure diagnostics.
- Require `APPLICATION_AUTOMATION_ENABLED=true` before external browsing runs.
- Expose `POST /application-automation/job-leads/:id/fill`.
- Expose automation run history through `GET /application-automation/runs`.

### 5. Follow-Up Automation Extension

Status: Done.

Reuse existing follow-up module:

- Keep manual follow-up creation/cancel/complete/send-now behavior.
- Add optional `autoFollowup` support to `POST /applications`.
- Validate that automatic scheduling has an email template and recipient source before creating the application.
- Create the follow-up through the existing follow-up service after the application is saved.
- Add job lead dashboard controls for scheduling a follow-up while creating an application from a lead.
- Keep BullMQ retry-safe job IDs and persisted follow-up records.

### 6. Recruiter Responses

Status: Done.

Add recruiter response tracking:

- MVP endpoint for manual response capture through `POST /recruiter-responses`.
- Link responses to `ApplicationEntity`, `RecruiterEntity`, and optionally `SentEmailEntity`.
- Store response type, received date, raw notes, and normalized outcome.
- Expose list/detail endpoints through `GET /recruiter-responses`.
- Add dashboard controls for logging and reviewing recruiter responses.

### 7. Next Actions

Status: Done.

Add deterministic suggestions:

- Follow up.
- Wait.
- Prepare for interview.
- Send thank-you email.
- Archive rejection.
- Negotiate offer.

Each suggestion includes a short explanation and source signals derived from application status, follow-up queue state, and logged recruiter responses.

Capabilities:

- Expose `GET /next-actions` for all application suggestions.
- Expose `GET /next-actions/applications/:applicationId` for a single application.
- Add dashboard widget for reviewing prioritized next actions.

### 8. App-Triggered Apply Sessions

Status: Done.

Add dashboard-triggered apply sessions:

- Start from the web app with LinkedIn or Naukri as the source.
- Open the site search or Naukri recommended jobs page with Playwright.
- Filter with `relevanceMode=fit_score` or `search_only`.
- Auto-submit Easy Apply / Naukri bulk when there are no unanswered screening questions.
- Pause when screening questions need answers; resume or skip from the dashboard.
- Save submitted applications into JobCopilot and mark matching job leads as Applied.

Endpoints:

- `POST /apply-sessions`
- `GET /apply-sessions`
- `GET /apply-sessions/:id`
- `POST /apply-sessions/:id/resume`
- `POST /apply-sessions/:id/cancel`

## Risks

- LinkedIn, Indeed, and Naukri may restrict scraping or automated form submission. Keep automation local, conservative, and user-confirmed.
- External job site DOMs change frequently. Site selectors must stay isolated in adapter modules.
- Recruiter response tracking requires a reliable email integration later. MVP should start with manual response capture.
- The API currently uses TypeORM `synchronize: true`, which is convenient for local development but should be replaced with migrations before production use.
- Apply sessions can still fail when sites change selectors, require CAPTCHA, or block automation. Keep `APPLY_SESSIONS_ENABLED` opt-in and use a logged-in storage state.

## Verification Commands

Use focused commands while building slices:

```bash
corepack pnpm --filter @jobcopilot/dtos build
corepack pnpm --filter api test -- --runInBand
corepack pnpm --filter api build
corepack pnpm --filter web build
```

Known local issue:

- `corepack pnpm build` currently fails in this shell because Turbo cannot resolve the package manager binary, while filtered workspace builds pass.

## Update Rule

Update this file after each slice:

- Move completed tasks in `Current Progress` to checked.
- Update the relevant section status.
- Add new risks or verification notes as they appear.
