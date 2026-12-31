# Project status

Last updated 29 December 2026. Version 0.62.0. Released as a public preview.

## Implemented and tested

- 48 controls, scoring with coverage, and the rule that missing data never passes
- Intelligence graph with four rules for combined risks, and the attack surface as a network
- Access view: what a person, guest, team, role or application reaches. Permissions on folders, files and SharePoint groups are not read
- Changes view: access and settings that changed between the two latest assessments. Older evidence is deleted, so earlier pairs cannot be compared
- Saved changes start with the first assessment after 0.43. An answer is what a person says, and Lantern does not check it. Only high priority is asked about
- The change report knows from 0.47 which assessments were compared. For older ones it says that changes can be missing
- Shared admin accounts are guessed from the name, in English and Swedish. Lantern cannot see how many people use an account
- How to put a change back is for high priority and changes saved from 0.45. The scripts are tested with stand-in cmdlets, never against a tenant. Lantern cannot tell whether an edited policy has been set back
- Messages about changes go to the accounts in the audit log, for high priority and changes saved from 0.44. Lantern does not send them. In Swedish, the values of a setting or a policy are left out
- Who made a change comes from the Entra audit log, 29 days back and at most 10 000 events. Checked against a real tenant for new accounts, applications with new access and policies. Events for roles, PIM, removed members, user settings and deleted MFA methods follow the documentation and have not been seen live. Changes in SharePoint settings and DNS are not in that log
- If they leave, if taken over, and compare two people. They only list, and change nothing. The script for closing an account is tested with stand-in cmdlets, not against a tenant. What each role can do comes from the Microsoft role reference, checked in December 2026
- Not used: the reports from Microsoft can be some days old, and mail to a group counts as use. Lantern does not see if a team is archived, or if another system uses a group. The reports were read from a real tenant with 42 groups. The archive script is tested with stand-in cmdlets, not against a tenant
- If you delete it: only Microsoft 365 groups and teams. Planner, flows, web pages, calendars and retention rules are not read, so the answer is never a promise
- Not what it seems: a comparison of names and IDs, not proof. The list of programs that attackers have used has 14 application IDs, and has to be updated by hand. No list is fetched. Who approved an app is not read
- When you stop working with a company: one domain at a time. Apps are found through their owner or a similar name, so some can be missing or belong to someone else. The script is tested with stand-in commands, never against a tenant
- Ways around: custom roles, roles that people can activate, and the owners of groups inside a group are not read. The owners of security groups are only known in assessments from 0.59 and later. The live test tenant has no groups in its policies, so the view is only tested with made up groups. Reading the kind and owners of a group is tried against the live tenant
- Security questions: common questions in our own words, not checked against the form of any company. They cover Microsoft 365 and DNS only. Roles that people can activate are not read, so an answer about administrators can miss someone
- Key people: only owners and permanent admin roles count. Roles through groups are not judged, and roles that people can activate are not read. Apps without an own secret or certificate are left out
- Look alike: names, members and activity are compared, never files or channels. A team with another name and other people is not found, and neither are teams that hold nearly everyone. The questions are not part of Who to ask
- Before you turn it on: devices and the sign-in log are not read, so old programs, scanners and device demands are not known. Roles that people can activate are not counted. The script is tested with stand-in cmdlets and the query has not been run, neither against a tenant
- If a secret leaks: Lantern reads permissions for Microsoft Graph, Exchange and SharePoint, not for other APIs or Azure subscriptions. Limits in Exchange for single apps are not visible. The script is tested with stand-in cmdlets and the query has not been run, neither against a tenant
- Licences that may not be needed: what a licence holds comes from the names of its service plans. Lantern does not read the size of a mailbox, archives, holds, the use of each app, or whether the licence comes from a group. The script checks the group when it runs, and is tested with stand-in cmdlets, not against a tenant
- Secrets: Microsoft tells when an app last signed in, not with which secret, and the date can be from a sign-in that failed. Certificates for single sign-on and secrets on enterprise applications are not read. The script is tested with stand-in cmdlets, not against a tenant
- New colleague: similar colleagues are found from shared teams, since departments and job titles are not read. Groups inside other groups, dynamic groups and groups outside Microsoft 365 groups are not judged. The script is tested with stand-in cmdlets, not against a tenant
- Several accounts: a guess from names and the first part of the address. It cannot tell two people with the same name apart, and a pair that turned out to be two people stays in the list. Names with a number in them, or with more than four words, are not taken for people. Names in other alphabets than the Latin one are only matched when they are written the same way
- Account marks: someone with the Analyst role says what an account is for. Lantern does not verify it. Marks are kept in the tenant settings, not in the evidence, so an older assessment is shown with the marks of today. Controls, scores, reports and the assistant do not use them
- Changes in email domains compare DNS at two assessments. What happened in between is not seen, and neither is who did it. DKIM is only known for Microsoft 365
- Policies in words: user actions, authentication contexts, workload identities and the names of locations and platforms are not read. Repeated policies are only found when the other one covers every app without conditions
- Signing in is worked out from the collected policies, not with the What If tool in Entra. Places, devices, risk, and policies for single apps are shown as policies that apply sometimes. The texts about what Microsoft does by itself, in the admin portals and for old mail programs, are general and not read from the tenant
- MFA methods come from the registration report. Lantern does not read when a method was last used or added, and does not send the messages
- Ready to do: collects what the other pages have prepared. It is not a full list of problems, and data that could not be read gives no job. For 20 000 users it adds about 0.7 seconds to the overview.
- Outside companies: the company comes from the address in the account name. Guests with direct access to a file through a link, and one company with several domains, are not put together
- Admin role review: only powerful roles, and not eligible ones in Privileged Identity Management. Lantern does not see what an administrator does, so a smaller role is a question and not an answer. The script is tested with stand-in cmdlets, not against a tenant
- Open to everyone: the advice comes from the name, the sensitivity label and the number of members. Files are not read, and names in other languages than English, Swedish, Norwegian, Danish and German are not understood
- Who to ask: Lantern does not send the messages, and only knows who was asked or has answered when someone says so. The answer itself is not stored. The messages are in English or Swedish, and so is the Excel list for access reviews. The printed list is only in English
- Access reviews: a list per owner as Excel and print, all lists and messages in one file (at most 200 owners at a time, guests left out), and a removal script from the answers. Status per owner, and later assessments check that removed access is gone. Lantern does not send the list and never runs the script. It keeps the counts, the ids of who was on the list and who to remove, not the file or the comments. Reviews can come back every 3, 6 or 12 months, with the same time for all owners in a tenant. The script is tested with stand-in cmdlets, not against a tenant
- Unused access: based on the last sign-in of the account. Microsoft does not say when a single team or role was last used, so an active person can have unused access that is not listed
- App review: the sign-in dates come from a Microsoft beta report. A date can come from a failed sign-in, and permissions for other APIs than Graph, Exchange and SharePoint are not read
- Not protected: each policy is read by itself, so two policies that cover each other show as partly. Eligible roles and the old per-user MFA are not read
- Emergency accounts: Lantern works out which accounts look like one, from the exceptions, the name and the use. Certificates and the alert in Azure Monitor are not read
- Email domains: a DKIM key in DNS does not prove that signing is on. Keys for other services than Microsoft 365 and the record for the onmicrosoft.com address are not checked
- What if: six changes. It works from collected data and does not read the sign-in log, so it cannot see old programs that sign in with a password. Turning off Anyone links is left out, since Microsoft does not say clearly what happens to links that exist
- Briefing: access changes in it always cover the time between the two latest assessments, since older evidence is deleted
- Every page in the menu: dashboard, briefing, what if, scanner, graph, remediation, identity, SharePoint, Copilot, licences, threats, compliance, Lantern AI, PowerShell studio, reports, automation, history, audit log, settings, tenants and control library
- Nine reports as PDF, Word, CSV, JSON and print. The Word files are checked as XML and opened with macOS, not in Word itself
- Tenant handbook: describes the latest assessment and does not judge it. It has the first 300 rows of each list. PIM-eligible roles are not in it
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
- The average for Secure Score. The unit is unclear, so Lantern shows it as not available.
- Azure OpenAI and compatible AI providers. They are tested against a simulated provider.
- The Azure template. It compiles, but has never been deployed.

## Planned

See [ROADMAP.md](ROADMAP.md).

## Test results, 29 December 2026

Run in the working copy before 0.62.0. The website review is from before 0.6.0.

| Check | Result |
|---|---|
| Types | No errors |
| ESLint | 0 errors, 1 warning |
| Unit and integration tests | 990 of 990 |
| Isolation and security tests on PostgreSQL 16 | 52 of 52 |
| End-to-end tests in Chromium | 68 of 68 |
| Platform in the browser, 3 widths, 2 themes, axe | 258 views, 0 issues |
| Website in the browser, 3 widths, 2 themes, axe | 22 pages, 0 issues, run before the last text changes |
| npm audit | 0 known vulnerabilities |
| Secret patterns in the Git history | None found |
| Builds, container image, Compose start | Passed |
| GitHub workflow: checks, browser and container | Passed |

The full review uses Chromium. Nine main pages were also opened in Firefox. Safari has not been tested. Automated accessibility checks do not find everything, and nobody has tested with a screen reader yet.

## Decisions

| Decision | Reason |
|---|---|
| Rebuilt from scratch | The earlier prototype was not available |
| PGlite in the demo, PostgreSQL otherwise | The demo needs no installation, and the SQL is the same |
| Own job table | Works in both databases without another service |
| No execution of scripts or changes in a tenant | Lantern should be safe to connect |
| `Sites.Read.All` is optional | It also allows reading file content |
| Apache License 2.0 | Recognised, with a patent grant, and it does not give away the name |
| The name TenantLantern | The working title was used by others and contained "M365". The new name was free on GitHub and npm in December 2026 |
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

1. Azure and AI costs
2. When to publish

## Next steps

1. Verify the optional permissions
2. Ask a few administrators to try the demo, and fix what confuses them
3. Publish
