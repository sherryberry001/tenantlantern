# Project status

Last updated 28 December 2026. Version 0.5.0, not released.

## Implemented and tested

- 48 controls, scoring with coverage, and the rule that missing data never passes
- Intelligence graph with four rules for combined risks, and the attack surface as a network
- Every page in the menu: dashboard, scanner, graph, remediation, identity, SharePoint, Copilot, licences, threats, compliance, Guardian AI, PowerShell studio, reports, automation, history, audit log, settings, tenants and control library
- Seven reports as PDF, CSV, JSON and print
- Roles, access per tenant, and row level security in PostgreSQL
- Jobs, schedules, retries, retention and notifications in the app
- Container image, Compose file, website and documentation

## Demo only

- "Simulate the fix" and "Reset demo". They do not exist in live mode.

## Verified against Microsoft 365, 28 December 2026

One tenant with 59 users, approved by its administrator.

- Entra sign-in, connecting a tenant and consent
- All 14 data sources in the core tier
- Counts of users, MFA registration, dormant administrators, groups, apps without owner, licences and Conditional Access policies were compared with a separate read of the tenant, and matched

The test found five faults that the simulation had missed. They are fixed. Four have tests, and the fifth, hidden text that showed in Firefox, was checked by eye. See the changelog.

## Built, but not verified against the real service

- Risky users, security alerts and sharing links. These permissions were not approved in the test.
- Large tenants, where paging, throttling and the caps matter.
- The average for Secure Score. The unit is unclear, so Guardian shows it as not available.
- Azure OpenAI and compatible AI providers. They are tested against a simulated provider.
- The Azure template. It compiles, but has never been deployed.
- The GitHub workflow. It has never run on GitHub. Its commands have been run locally.

## Planned

See [ROADMAP.md](ROADMAP.md).

## Test results, 28 December 2026

Run from a clean clone.

| Check | Result |
|---|---|
| Types | No errors |
| ESLint | 0 errors, 1 warning |
| Unit and integration tests | 499 of 499 |
| Isolation and security tests on PostgreSQL 16 | 45 of 45 |
| End-to-end tests in Chromium | 14 of 14 |
| Platform in the browser, 3 widths, 2 themes, axe | 162 views, 0 issues |
| Website in the browser, 3 widths, 2 themes, axe | 20 pages, 0 issues |
| npm audit | 0 known vulnerabilities |
| Secret patterns in the Git history | None found |
| Builds, container image, Compose start | Passed |

The full review uses Chromium. Nine main pages were also opened in Firefox. Safari has not been tested. Automated accessibility checks do not find everything, and nobody has tested with a screen reader yet.

## Decisions

| Decision | Reason |
|---|---|
| Rebuilt from scratch | The earlier prototype was not available |
| PGlite in the demo, PostgreSQL otherwise | The demo needs no installation, and the SQL is the same |
| Own job table | Works in both databases without another service |
| No execution of scripts or changes in a tenant | Guardian should be safe to connect |
| `Sites.Read.All` is optional | It also allows reading file content |
| Apache License 2.0 | Recognised, with a patent grant, and it does not give away the name |
| No CIS mapping | The terms for reuse are not confirmed |

## Limitations

- Sign-in activity needs Entra ID P1. Eligible roles in PIM are not read.
- Sharing links: 200 group sites, top level of the default library. The result is always marked partial.
- Groups are capped at 1,000, and tables on screen at 5,000 rows.
- PDF reports support Western European characters only.
- Rate limits are per process.
- Some "Page not found" pages answer with HTTP 200, because the page has started to stream. Access that is denied to a tenant answers 404.

## External dependencies

Microsoft Graph and Entra ID in live mode. PostgreSQL 16 outside the demo. An AI provider only if you add one.

## Blocked until the owner decides

1. Confirmation, before publishing, that no employer has a claim to the code
2. Product name. Other GitHub projects have similar names, and Microsoft has rules for its trademarks
3. A remote repository, private at first
4. Azure and AI costs
5. How the use of AI coding tools is described on the About page

## Next steps

1. Make decisions 1 to 3
2. Verify the optional permissions
3. Run the workflow on GitHub
4. Ask a few administrators to try the demo, and fix what confuses them
5. Publish
