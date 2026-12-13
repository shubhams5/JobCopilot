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
   - Launch mode: automatic on supported application pages, or manual only
   - Per-domain enable/disable for LinkedIn, Naukri, Indeed, Greenhouse, Lever, Workday, Ashby
   - **Activate JobCopilot on this page** for the current tab

## Website permissions

- Built-in job sites use required MV3 `host_permissions` listed in `wxt.config.ts`.
- The extension does **not** request blanket page access through a required `<all_urls>` host permission.
- Generic company career portals use `optional_host_permissions`. Chrome asks for that origin when you activate JobCopilot there.
- If permission is denied, the widget stays hidden. JobCopilot never bypasses Chrome’s decision.
- Unsupported or unrelated websites stay hidden unless you activate and grant access.

## Widget controls

| Control | Behavior |
| --- | --- |
| Drag handle | Moves the floating widget. Small pointer jitter does not click controls. |
| Minimize | Collapses to the compact launcher. Assist session stays. |
| Hide / Close | Collapses to the compact launcher (session stays). A full page reload shows the launcher again on supported sites. Use popup **Activate** if it is still missing. |
| Edge docking | Snaps near left/right/bottom edges and restores after reload. |
| Position | Saved in `chrome.storage.local` with minimize/dock prefs. Session answers stay in assist storage, not widget prefs. |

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

## Keyboard shortcuts (Naukri side panel & multi-apply)

On Naukri multi-apply, clicking outside the follow-up side panel can close the drawer and cancel the application. Use Chrome keyboard shortcuts so no pointer click or focus loss hits the page:

| Command | Default shortcut | Action |
| --- | --- | --- |
| `assist-apply` | `Alt+Shift+F` | Open the JobCopilot panel, detect the currently open form fields, and map answers |
| `confirm-fill` | `Alt+Shift+G` | Fill the reviewed answers into the open form (only active in review mode) |

After filling a step on Naukri, press `Alt+Shift+F` again when new follow-up questions appear; in default **Unfilled only** mode, only the newly shown empty fields are detected and mapped.

To view or customize these shortcuts in Chrome, open `chrome://extensions/shortcuts` and edit the **JobCopilot** bindings.

## Assist Apply

1. Open a job application while logged into that site in Chrome.
2. Open the JobCopilot widget and click **Assist Apply**.
3. The extension detects fields, including questions that appear together (Naukri collective screening) or across steps (LinkedIn Easy Apply, Workday, Greenhouse, generic career pages).
4. The API resolves answers from Candidate Memory in one batch:
   - confirmed screening answer
   - structured fact, only when the question is about that fact
   - equivalent wording for the same fact
   - PostgreSQL full text when the database is available
   - one AI draft batch for unresolved narrative questions
5. Review every row. Verified answers, candidate facts, AI drafts, and missing facts are labeled separately. Compensation and skill years from defaults stay unconfirmed until you save them.
6. Fill approved answers. **Unfilled only** is the default and leaves existing values alone. **Fill all** asks for a second click before overwrite.
7. Submit the application yourself. JobCopilot records it only after **Check submission** finds a confirmation, or after you click **I submitted successfully**.

Candidate Memory is the only profile store (`/candidate-memory`). Import a resume with `POST /candidate-memory/import-resume`. A bundled resume sample is not treated as the current confirmed resume. Total experience is not reused as Node.js, NestJS, MongoDB, or Cosmos DB experience.

### Browser limits

- File inputs cannot be filled silently. Choose the resume yourself.
- Cross-origin iframes are reported as manual.
- Same-origin iframes and open shadow roots are scanned.
- New questions after a step change are detected, then you click Assist again. The extension does not loop a full-page scan.

### Local fixtures

`apps/extension/fixtures/` holds mock application pages. They are not live LinkedIn or Naukri accounts. Final submit controls are marked manual.

```bash
corepack pnpm --filter extension test
corepack pnpm --filter extension compile
corepack pnpm --filter extension build
```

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
