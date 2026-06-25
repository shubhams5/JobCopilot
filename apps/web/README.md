# Web App

The web app is a Next.js dashboard for managing applications, recruiters, follow-ups, email templates, and AI-assisted drafting tools.

## Development

From the workspace root:

```bash
pnpm --filter web dev
```

The app runs at `http://localhost:3000`.

## Build

```bash
pnpm --filter web build
```

## Runtime Expectations

- The frontend expects the API at `http://localhost:3001`.
- The dashboard uses TanStack Query for API state.
- shadcn-style UI primitives live in `components/ui`.

## Main Areas

- `app/dashboard.tsx`: main dashboard shell
- `app/widgets`: dashboard widgets and feature UIs
- `components/ui`: shared UI primitives
