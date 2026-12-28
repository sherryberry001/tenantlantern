# Methodology

Every number in Guardian can be worked out by hand. This page shows how.

## From data to result

1. A collector reads one data source and returns it with a status: complete, partial, forbidden, unlicensed, error or not collected.
2. The engine checks the status before any control runs. Without the data, the result is Unknown, Not applicable or Error.
3. With partial data, a control can still find a problem. It cannot pass, since the missing part may hide one.
4. The control returns a result with its evidence and the affected objects.

## Security score

Each control has a weight: critical 10, high 6, medium 3 and low 1. A pass earns the full weight, a warning half, and a fail nothing.

> Score = earned weight / assessed weight × 100

Controls that do not apply are left out. Controls that could not be assessed are not in the score either, but they lower the **coverage**, which is always shown next to it. A high score with low coverage says little.

## Copilot readiness

A weighted mean of six areas. Each area has a score like the one above.

| Area | Weight |
|---|---|
| Oversharing | 30% |
| Identity security | 20% |
| External collaboration | 15% |
| Information protection | 15% |
| Governance | 15% |
| Licensing | 5% |

Oversharing weighs most because Copilot can use everything a person has access to. The weights are the project's own judgement. Microsoft has not reviewed or approved them.

## Combined risks

The intelligence graph links users, roles, groups, sites and applications. Every link comes from a collected record. Four rules look for weaknesses that meet in the same place:

- An administrator with several weaknesses, such as no MFA and no recent sign-in
- An application with broad permissions that nobody looks after
- A workspace that is shared more widely than intended
- A risky user with a Copilot licence

The priority is a sum of points, and each point is shown with its reason. A combined risk is not proof that an attack is possible or has happened.

## Limitations

- Eligible roles in Privileged Identity Management are not included, only active ones.
- Sharing links are checked at the top level of the default library, for up to 200 group sites.
- At most 1,000 groups are read per tenant. If there are more, the data is marked partial.
- File content, labels on files and DLP policies are not checked.
- Sign-in activity needs Entra ID P1. Without it, no account is called inactive.
- The framework mapping is made by the project. A result can support an audit, but it does not show compliance.
