# JobCopilot Browser Extension (MV3)

AI career assistant that runs inside Chrome/Edge: floating widget on job pages, form assist with review-before-fill, and integration with the JobCopilot API.

## Stack

- [WXT](https://wxt.dev) + React + TypeScript
- Manifest V3
- Talks to Nest API `/extension/*` with Bearer token auth

## Setup

1. Set an API token (same value in API env and extension popup):

```bash
# apps/api .env (or environment)
JOBCOPILOT_EXTENSION_TOKEN=dev-extension-token
```

2. Install and run the extension in dev:

```bash
corepack pnpm install
corepack pnpm --filter extension dev
```

3. Chrome → Extensions → Developer mode → **Load unpacked** → select:

`apps/extension/.output/chrome-mv3`

4. Open the extension popup → set:
   - API base URL: `http://localhost:3001`
   - Extension token: same as `JOBCOPILOT_EXTENSION_TOKEN`
   - **Test connection**

5. Visit a job page (LinkedIn Jobs, Naukri, Indeed, Greenhouse, Lever, Workday, Ashby, or a careers page). Use the **JC** floating button.

## Widget actions

| Action | Behavior |
|--------|----------|
| Analyze Job | JD analysis + fit vs Candidate Memory |
| Fit Score | Fit score / recommendation |
| Generate Summary | Short JD summary |
| Save Job | Creates a job lead |
| Track Application | Creates an application row |
| Assist Apply | Detect form → map answers → review → fill on confirm |

**Assist Apply never clicks Submit/Apply** on the host page. Resume file inputs must be selected manually (browser security).

## Build / zip

```bash
corepack pnpm --filter extension build
corepack pnpm --filter extension zip
```

## Architecture notes

- Content scripts extract job metadata and inject the widget
- Form detection/fill runs in-page
- API mapping reuses `AiFieldMapperService` (Candidate Memory + lexicon + AI)
- Assist sessions use `executionMode: extension` (no Playwright)
