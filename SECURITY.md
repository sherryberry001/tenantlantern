# Security policy

## Report a vulnerability

Do not open a public issue. Use **Report a vulnerability** under the Security tab of the repository.

> The project is not published yet. Private reporting will be turned on before the repository becomes public.

Please include what you found, how to repeat it, and what an attacker could gain. Do not test against tenants or installations that are not yours.

This is a small project without a paid team. The aim is to answer within five working days, and to publish a fix and an advisory together. You are credited if you want to be.

## Supported versions

Only the latest version gets fixes until 1.0.

## Most interesting

- Reading or changing data of another tenant
- Getting a tenant connected without its administrator
- Leaking tokens, keys or tenant data in logs, reports or AI requests
- Making generated scripts do something other than what they say
- A control that passes although data is missing

The [threat model](THREAT_MODEL.md) describes the protections and the known gaps.
