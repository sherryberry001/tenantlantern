# Installation and local development

## Requirements

- Node.js 22.12 or later, with npm
- PostgreSQL 16 for live mode. Demo mode uses an embedded database
- PowerShell 7 if you want the tests to check the syntax of generated scripts. Without it, that test is skipped

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | The platform on port 3200, with live reload |
| `npm run dev:site` | This website on port 3210 |
| `npm run build` and `npm start` | A production build |
| `npm run check` | Types, lint and unit tests |
| `npm run test:e2e` | Browser tests. Run `npm run build` and `npx playwright install chromium-headless-shell` first |
| `npm run docs:generate` | Updates the control and permission reference |

To run the database tests on PostgreSQL as well, set `TEST_DATABASE_URL`.

## Settings

Settings are environment variables. `.env.example` lists them all.

| Variable | Default | Meaning |
|---|---|---|
| `GUARDIAN_MODE` | `demo` | `demo` or `live`. A deployment is one or the other |
| `GUARDIAN_BASE_URL` | `http://localhost:3200` | The public address. Live mode needs https, except on localhost |
| `DATABASE_URL` | none | PostgreSQL. Required in live mode |
| `GUARDIAN_DATA_DIR` | `data/demo` | Folder for the embedded demo database |
| `SESSION_SECRET` | random in demo | At least 32 characters. Required in live mode |
| `GUARDIAN_WORKER` | `on` | Turn off to run the web part without background jobs |
| `ENTRA_*` | none | See [App registrations](entra-setup.md) |
| `AI_*` | off | See [Guardian AI](ai.md) |
| `LOG_LEVEL` | `info` | Logs are JSON lines on standard output |

Guardian checks the settings when it starts. If something is missing it stops and names the variable.

## Where things are

| Folder | Contents |
|---|---|
| `packages/core` | Engine, controls, Graph client, scoring, risk graph, reports and scripts. No framework |
| `packages/demo` | The fictional tenants |
| `packages/ui` | Design tokens and shared components |
| `apps/platform` | The application |
| `apps/site` | This website |
