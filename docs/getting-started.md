# Getting started

The quickest way to see Lantern is demo mode. It needs no Microsoft tenant, no database and no account. Everything in it is made up.

## Run the demo

You need Git and Node.js 22.12 or later.

```bash
git clone https://github.com/sherryberry001/tenantlantern.git
cd tenantlantern
npm install
npm run build
npm start
```

Open <http://localhost:3200>. The first start takes a few seconds, because Lantern creates three fictional tenants with six months of history.

Prefer containers? See [Docker](docker.md).

## Take the tour

1. **Dashboard.** Alder & Finch Logistics scores 35 of 100. Open "How this is calculated" to see why.
2. **Intelligence graph.** Pick a combined risk on the left. You see the objects involved, the evidence, and which single fix breaks the chain. The Access tab shows what a person, team, role or app reaches, and why. For a person you can also see what to hand over if they leave, what someone could do with a stolen account, or compare them with someone else. The Changes tab shows what is different since the assessment before, and who did it when the audit log in Entra ID says so. The Reviews tab gives every team owner an Excel list to answer, and shows the teams where there is nobody to ask. Open the answered list there and you get a script to review. Save the answers, and the next assessment checks that the access is gone.
3. **A finding.** Open "All administrators are registered for MFA". Choose "Simulate the fix", then "Reassess". The finding is resolved because the new assessment passes, not because someone ticked a box.
4. **Another role.** Open the account menu and view the demo as Ravi, who is a viewer. The buttons that change things are gone, and so is one of the tenants.
5. **Reports.** Open the executive report, or download it as PDF, Word, CSV or JSON. **Tenant handbook** describes how the tenant is set up.

To start over, choose "Reset demo" under Workspace settings.

## Use it with a real tenant

Live mode needs PostgreSQL and two app registrations. Start with [App registrations](entra-setup.md).

> Live mode has been verified in one small tenant with the core permissions. Try it in a test tenant first.
