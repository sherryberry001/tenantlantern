# Threat model

Guardian holds a map of the weak spots in one or more tenants. That makes it a valuable target even though it cannot change anything.

## What to protect

1. The collector certificate. It gives read access to every connected tenant.
2. Assessment data: names, roles, findings and combined risks.
3. The line between tenants.
4. The truth of the results. A false pass is a security problem.

## Threats and protections

| Threat | Protection | What remains |
|---|---|---|
| A user reads another tenant | Access check on each request, row level security, tests with raw SQL on PostgreSQL | The owner role of the database is not filtered |
| Someone connects a tenant they do not control | Administrator sign-in in that tenant, then consent for the same tenant. State is random, single-use and tied to the browser | Relies on the `wids` claim from Microsoft |
| Stolen session | HttpOnly cookie, Secure and `__Host-` with https, eight hours, role read from the database each time | Removing an app role takes effect at the next sign-in, at most eight hours later |
| Request from another site | SameSite cookies, origin check on POST routes and server actions | |
| Script injection through tenant data | React escaping, nonce-based CSP, no raw HTML from data | Inline styles are allowed |
| Harmful names in generated scripts | Only validated object IDs from the tenant go into scripts | People should still read them |
| Formulas in CSV files | Risky first characters are neutralised | |
| Prompt injection through tenant data | The model has no tools, no names are sent, and invented controls are rejected | The wording of an answer can still be wrong |
| Data sent to an AI provider | Off by default, redaction, workspace switch | Names typed in a question are sent |
| Tokens in logs | Only error names and messages are logged, secrets are redacted | |
| A malicious Graph response or link | Follow-up links are only followed to the Graph host. Size and time limits | |
| Missing permission looks like good security | The engine gives Unknown and lowers coverage. Tested for every control | |
| A person approves their own change | The requester cannot approve | An owner controls who has roles |
| Vulnerable dependency | Lock file, audit in CI, update requests | |
| Demo open on a network | Listens on localhost by default. Data is fictional | Anyone who can reach a published demo can change it |

## Known gaps

- The database is not encrypted by Guardian. Use encrypted storage.
- Rate limits are per process.
- There is no automatic alert for unusual use of Guardian itself.
- No external security review has been done.
- Live mode has not been tested against a real tenant.

## For operators

Keep the certificate key outside the image, renew it at least once a year, use PostgreSQL with TLS, require MFA for everyone with a Guardian role, and remove the collector from tenants you no longer assess.
