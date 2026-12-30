# TenantLantern

See how Microsoft 365 risks connect, and what to fix first.

**[tenantlantern.com](https://tenantlantern.com)** · [Documentation](https://tenantlantern.com/docs) · [Latest release](https://github.com/sherryberry001/tenantlantern/releases)

Lantern reads the configuration of a Microsoft 365 tenant, checks it against 48 documented controls, and shows where separate weaknesses meet. It covers identity, privileged access, Conditional Access, applications, SharePoint sharing, licences and Copilot readiness.

![The intelligence graph with a fictional tenant](apps/site/public/screens/graph-dark.webp)

> **Status: preview, version 0.5.** Demo mode is complete. Live mode has been verified in one small tenant with the core permissions. Try it in a test tenant first.
>
Licensed under the [Apache License 2.0](LICENSE).

## Try it

You need Node.js 22.12 or later. No tenant and no database.

```bash
git clone https://github.com/sherryberry001/tenantlantern.git
cd tenantlantern
npm install
npm run build
npm start
```

Open <http://localhost:3200>. All organisations and people in the demo are made up.

## What it does

- **Intelligence graph.** Links users, roles, groups, sites and apps, and finds weaknesses that meet in one place. Shows the evidence and which fix breaks the chain. The Access view answers who reaches what through teams, groups and roles, what to hand over when someone leaves, what a stolen account could do, and how two people differ. The Changes view shows who got more or less access since last time.
- **Honest results.** Data that could not be read gives Unknown, never Pass. Every score shows its calculation and its coverage.
- **Copilot readiness.** What to tidy up before more people get Copilot.
- **Remediation.** Owner, due date, approval by someone else, risk acceptance with an end date. A finding is resolved only when a new assessment passes.
- **Scripts you run yourself.** PowerShell with `-WhatIf`, impact and rollback. Lantern never changes a tenant.
- **Reports.** Nine reports as PDF, Word, CSV, JSON or print, with a handbook for whoever takes over the tenant.
- **Several tenants.** Kept apart in the application and by row level security in PostgreSQL.
- **Optional AI.** Off the network by default. No names or accounts are sent when you turn it on.

## Documentation

[Getting started](docs/getting-started.md) · [Installation](docs/installation.md) · [Docker](docs/docker.md) · [Azure](docs/azure.md) · [App registrations](docs/entra-setup.md) · [Permissions](docs/permissions.md) · [Methodology](docs/methodology.md) · [Controls](docs/controls.md) · [Architecture](ARCHITECTURE.md) · [Threat model](THREAT_MODEL.md)

## Other tools

[Maester](https://maester.dev), [ScubaGear](https://github.com/cisagov/ScubaGear) and [Monkey365](https://github.com/silverhack/monkey365) are established open-source tools with more checks than Lantern. Use them if you want broad configuration tests from the command line. Lantern puts its effort into how risks combine, the work after the finding, and results that people outside the security team can read.

## Take part

Start with [CONTRIBUTING](CONTRIBUTING.md). Report security problems as described in [SECURITY](SECURITY.md), not in a public issue.

Independent open-source project. Not affiliated with, endorsed by or certified by Microsoft. Microsoft 365, Entra, SharePoint and Copilot are trademarks of Microsoft.
