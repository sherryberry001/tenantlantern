# Contributing

Thank you for helping. A clear report of a wrong result is worth as much as code.

The project uses the [Apache License 2.0](LICENSE). What you contribute is covered by the same licence. Only send code that you have the right to share, and check with your employer if you are not sure.

## Report a wrong result

Use the "Wrong result" issue form. Say which control it was, what you expected and why. Remove names, domains, IDs and tokens first.

## Propose a control

Use the "Control proposal" form before you write code. A good control:

- finds something an administrator can act on
- can be decided from read-only data in Microsoft Graph
- has a page on Microsoft Learn behind it
- does not need a new broad permission. If it does, explain why it is worth it

How to write one: [docs/CONTROL_SCHEMA.md](docs/CONTROL_SCHEMA.md).

## Work on the code

```bash
npm install
npm run dev
npm run check
```

- Tests come with the change. Bugs get a test that fails first.
- Missing data must never become a pass.
- Tenant data is only read through `requireTenant().run` or `inTenant`.
- Never add a write call to the Graph client.
- Never use data from a real tenant in tests, screenshots or issues.
- Text in the product is short and plain. Say what happened and what to do.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).

If you used an AI tool, you are still the author. Read, understand and test what you send.

Everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md).
