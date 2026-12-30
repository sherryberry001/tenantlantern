# Architecture

```mermaid
flowchart LR
  B[Browser] --> W[Next.js application]
  W --> D[(PostgreSQL or PGlite)]
  J[Job worker] --> D
  J --> C{Mode}
  C -- live --> G[Graph client, GET only] --> M[Microsoft Graph]
  C -- demo --> F[Fictional tenants]
  J --> E[Engine and controls] --> D
  W -. optional .-> A[AI provider]
```

## Parts

**`packages/core`** has no framework, database or network dependency apart from the Graph client, which takes `fetch` as a parameter. Collectors turn Graph responses into datasets. The engine turns datasets into results. Scoring, the risk graph, licences, reports, scripts and the assistant are pure functions of those.

**`packages/demo`** creates datasets for three fictional tenants from a fixed seed. They go through the same engine as live data. Demo results are calculated, never written by hand.

**`apps/platform`** is a Next.js application. Pages read on the server, server actions write, and a worker in the same process runs jobs.

## One assessment

1. A person or a schedule adds a row to `jobs`. A unique index allows one active job per tenant.
2. A worker claims it with `FOR UPDATE SKIP LOCKED`, so several workers are safe.
3. The connector for the mode collects datasets. Each one gets its own status, and one failure does not stop the others.
4. The engine evaluates all controls. Results, scores, work items and notifications are stored in one transaction.
5. A job without a heartbeat for five minutes is taken over. A failed job is retried after 30 and 60 seconds.

## Tenant isolation

- `requireTenant()` checks access in the database on every request. It is the only way for request code to reach tenant data.
- It opens a transaction that sets the workspace and tenant, and switches to the role `lantern_app`. Row level security then filters every table, also if a query forgets a condition.
- `lantern_app` cannot read sign-in state, change the audit log or alter tables.
- The connection itself uses the owner role, which is not filtered. Only a short list of files may use it, and a test fails if the list grows.

## Decisions

| Decision | Reason |
|---|---|
| Drizzle with hand-written SQL migrations | The same schema runs on PostgreSQL and on PGlite, so the demo needs no database. The migration tool was left out because of vulnerable dependencies |
| Own job table | A queue library did not run on PGlite. The table is about 60 lines of code |
| The engine handles missing data | Each control would otherwise have to remember it |
| Two app registrations | Sign-in and collection have separate rights |
| Certificate for collection | No long-lived secret with access to tenants |
| Content Security Policy with nonces | Blocks injected scripts. Inline styles are allowed because charts need them |
| Site is a static export | It has no server and no data to protect |

## Data kept

| Data | How long |
|---|---|
| Results and scores | Until deleted, or the retention time |
| Raw evidence, including names | The two latest assessments |
| Changes between assessments, with names and answers | A year, or the retention time |
| Access tokens | In memory only |
| Sign-in state | Ten minutes, one use |
| Audit log | As long as the workspace |
