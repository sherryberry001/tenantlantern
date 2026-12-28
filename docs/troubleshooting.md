# Troubleshooting

**Guardian stops with "Invalid configuration".** The lines below name each variable and what is wrong with it.

**The demo looks odd after an update.** Stop Guardian, delete the folder `data/demo`, and start again. The folder only holds demo data.

**Port 3200 is in use.** Start with `PORT=3300 GUARDIAN_BASE_URL=http://localhost:3300 npm start`.

**The assistant or sign-out answers 403.** `GUARDIAN_BASE_URL` differs from the address in your browser. They must match exactly, including the port.

**"Your account has no Guardian role."** Assign one of the four app roles to the person under Enterprise applications, then sign in again.

**"Sign in with a Global Administrator..." although you did.** The `wids` claim is missing from the ID token. See step 4 in [App registrations](entra-setup.md).

**"Microsoft has not activated the approved permissions yet."** Consent can take a few minutes to take effect. Guardian tries three times. If it still fails, wait a little and run the assessment again.

**Many controls are Unknown.** Open the dashboard and look at Data freshness. It says which data source was refused and why. The usual reason is a permission without admin consent.

**Nobody is shown as inactive.** Sign-in activity needs Entra ID P1 in the tenant.

**Site names look like random letters.** The tenant hides names in usage reports. It is a setting under Reports in the Microsoft 365 admin center.

**Sites are called "Site 1a2b3c4d".** Microsoft left the address out of the usage report. Look up the site ID in the SharePoint admin center.

**An assessment stays queued.** The worker is off, or cannot reach the database. Check `GUARDIAN_WORKER` and the log.

**"permission denied for table" after a restore.** A PostgreSQL backup does not include roles, so the grants are lost if the role is missing. Create it on the new server before you restore: `create role guardian_app nologin; grant guardian_app to <the user Guardian connects as>;`. Guardian stops instead of reading without tenant isolation.

Logs never contain tokens, but they can contain tenant IDs. Look through them before you share them.
