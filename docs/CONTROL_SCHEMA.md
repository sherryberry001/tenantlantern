# Write a control

A control is one object with metadata and one pure function. It gets collected data and returns a result. It never calls the network, reads the clock or touches the database.

## Example

```ts
define({
  id: 'SP-004',
  title: 'Legacy authentication is off in SharePoint',
  category: 'sharepoint',
  severity: 'high',
  description: 'Checks whether SharePoint accepts apps without modern authentication.',
  rationale: 'Legacy authentication cannot enforce MFA.',
  datasets: ['sharepointSettings'],
  remediation: {
    summary: 'Block apps that do not use modern authentication.',
    steps: ['Find out which apps still use it.', 'Turn it off in the SharePoint admin center.'],
    impact: 'Old apps stop working.',
    effort: 'low',
  },
  references: [{ title: 'Control access from unmanaged devices', url: 'https://learn.microsoft.com/...' }],
  frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-03' }],
  evaluate({ data }) {
    const on = data.sharepointSettings.isLegacyAuthProtocolsEnabled;
    const evidence = [{ dataset: 'sharepointSettings', label: 'Legacy authentication', value: on }];
    return on
      ? outcome('FAIL', 'SharePoint accepts legacy authentication.', evidence)
      : outcome('PASS', 'SharePoint blocks legacy authentication.', evidence);
  },
})
```

## Fields

| Field | Rule |
|---|---|
| `id` | Prefix and three digits. Never reused |
| `title` | Says what is true when the control passes |
| `severity` | Critical: direct way to take over the tenant. High: likely way in or large exposure. Medium: weakens protection. Low: hygiene |
| `datasets` | Everything the function reads. `data` is typed to exactly these |
| `licence` | Only if the control needs more than its data sources do |
| `copilot` | The readiness area it counts in, if any |
| `remediation` | What to do, in order, and what users will notice |
| `references` | At least one page on Microsoft Learn |
| `frameworks` | Reference numbers only. Never copy text from a standard |

## Rules for the function

- Return only `PASS`, `WARNING`, `FAIL` or `NOT_APPLICABLE`. The engine decides Unknown and Error.
- Do not handle missing data. The engine never calls you without it, and turns a pass on partial data into Unknown.
- Always return evidence, also for a pass.
- List the affected objects for a fail when there are any.
- Use `now` and `settings` from the context.

## Add it

1. Put it in the right file under `packages/core/src/controls`.
2. Make sure a demo tenant fails it and another passes it. A test checks this.
3. Run `npm run docs:generate` and `npm run check`.

All controls are tested automatically with every data status, so a control that passes without data cannot be merged.
