# Small problems that meet

Security findings usually come as a list, sorted by severity. The list does not show when three findings are about the same person.

In the demo company Alder & Finch Logistics, Dmitri Keller is a Global Administrator. The account has no MFA method, has not signed in for six months and is synchronised from on-premises. In a list, that is one row in each of three findings, next to other people. Together they mean that one leaked password could open the whole tenant, and that nobody would notice the account being used.

## Try it

1. Start the demo with the steps in [Getting started](../getting-started.md).
2. Open **Intelligence graph** and choose "Dmitri Keller is an exposed administrator".
3. Read **Evidence**. Every line says which data it came from.
4. Look at **Priority**. The number is a sum, and each part has a reason.
5. Compare the fixes under **Break the chain**. Registering MFA helps today, but leaves an administrator that nobody uses. Removing the role takes away the reason to attack the account.

## In your own tenant

You do not need Lantern for the idea.

1. Export three lists: who has an administrator role, who has registered MFA, and when each user last signed in. The last one needs Entra ID P1.
2. Join them on the user ID.
3. Start with the people who show up as a problem in all three.

Check your emergency access accounts by hand. They should be unused, so they will always look dormant, but they still need strong sign-in and an alert when someone uses them.

## Go further

The same thing happens outside identity. A site shared with everyone is one problem. A site shared with everyone, without an owner, in a company that has just turned on Copilot is a bigger one. Choose "Board Papers is shared more widely than intended" in the graph to see an example.
