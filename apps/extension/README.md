# JobCopilot Browser Extension (MV3)

AI career assistant that runs inside Chrome/Edge: floating widget on job pages, form assist with review-before-fill, and integration with the JobCopilot API.

## Stack

- [WXT](https://wxt.dev) + React + TypeScript
- Manifest V3
- Talks to Nest API `/extension/*` with Bearer token auth

## Ports (important)

| App         | Port     | Role                                |
| ----------- | -------- | ----------------------------------- |
| `web`       | **3000** | Next.js dashboard                   |
| `api`       | **3001** | Nest API (extension must call this) |
| `extension` | **3002** | WXT HMR / chrome runner only        |

Do **not** set the extension popup API base URL to `:3000` or `:3002`. Use:

`http://localhost:3001`

Root `pnpm dev` starts **api + web** only. For the extension:

```bash
corepack pnpm --filter extension dev
# or
corepack pnpm dev:extension
```

To run everything: `corepack pnpm dev:all` (extension uses 3002 so it no longer fights Next on 3000).

## Setup

1. **Start the API from this repo** (`D:\Projects\JobCopilot`), not an old copy:

```bash
cd D:\Projects\JobCopilot
# PowerShell:
$env:JOBCOPILOT_EXTENSION_TOKEN="dev-extension-token"
corepack pnpm --filter api dev
```

You should see `API is running on http://localhost:3001`.

2. Quick check in a browser or terminal:

`http://localhost:3001/extension/health`

- **200 JSON** → API is correct
- **404** → wrong process (often Next.js on `:3000`) or API not restarted after pulling extension code
- **Connection refused** → API is not running

3. Install and run the extension:

```bash
corepack pnpm --filter extension dev
```

Load unpacked: `apps/extension/.output/chrome-mv3`

4. Popup settings:
   - API base URL: `http://localhost:3001` (not `:3000`)
   - Extension token: same as `JOBCOPILOT_EXTENSION_TOKEN`
   - **Test connection**

## Widget actions

| Action           | Behavior                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| Analyze Job      | JD analysis + fit vs Candidate Memory                                                                               |
| Fit Score        | Fit score / recommendation                                                                                          |
| Generate Summary | Short JD summary                                                                                                    |
| Save Job         | Creates a job lead                                                                                                  |
| Check submission | Detects a success message; if none is found, offers explicit manual confirmation before creating an application row |
| Assist Apply     | Detect form → map answers → review → fill on confirm                                                                |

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
