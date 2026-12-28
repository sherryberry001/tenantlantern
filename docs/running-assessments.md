# Assessments and remediation

## Run an assessment

Choose **Run assessment** on the dashboard, or set a schedule under **Automation**. A background job collects the data, evaluates the controls and stores the result. If it fails it tries again up to three times, and then you get a notification.

## What the results mean

| Result | Meaning |
|---|---|
| Pass | The data was complete and no problem was found |
| Warning | A smaller problem, or something to review |
| Fail | A problem that needs attention |
| Unknown | The data could not be read, or was incomplete. Not a pass |
| Not applicable | The control does not apply, for example because a licence is missing |
| Error | The data source failed |

## Work on a finding

| Step | Who |
|---|---|
| Set an owner and a due date, start work, write notes | Analyst |
| Request approval | Analyst |
| Approve the change | Admin, but never the person who asked |
| Accept the risk until a date, with a reason | Admin |
| Mark as false positive, with a reason | Admin |

Nobody can set a finding to resolved. That happens when a later assessment passes. If the problem returns, the finding opens again. Accepted risks open again after their date.

Accepted risks and false positives still count in the score, because the setting in the tenant is unchanged.

## Generated scripts

**PowerShell studio** has scripts for some controls. Guardian never runs them. Read the script, run it with `-WhatIf`, and only then for real. The generated Conditional Access policies start in report-only mode.

## Compare

**Assessment history** shows what changed between any two assessments. Raw evidence is kept for the latest two. Results are kept until you delete them or set a retention time.
