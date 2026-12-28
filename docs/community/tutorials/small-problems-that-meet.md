# Small problems that meet

Draft. Not published.

Security findings usually come as a list, sorted by severity. The list does not show when three findings are about the same person.

In the demo company Alder & Finch Logistics, Dmitri Keller is a Global Administrator. The account has no MFA method, has not signed in for months and is synchronised from on-premises. The list has one row for each. Together they mean that a forgotten password could open the whole tenant, and that nobody would miss the account.

## Try it

1. Start the demo with the steps in [Getting started](../../getting-started.md).
2. Open the intelligence graph and choose the risk about Dmitri Keller.
3. Read the evidence. Every line says which data source it came from.
4. Look at how the priority is calculated.
5. Compare the fixes. Each one removes part of the combination. Removing the role takes away the access to the tenant, while registering MFA still leaves a dormant administrator.

## In your own tenant

You do not need Guardian for the idea. Export your role assignments, your MFA registration report and the last sign-in for each user. Join them on the user ID, and start with the people who appear in all three.
