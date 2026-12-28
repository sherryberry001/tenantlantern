# Unknown is not a pass

Draft. Not published.

A security report with only green ticks can mean two things. Either everything is fine, or the tool could not look.

Take risky users. Microsoft gives that list only to tenants with Entra ID P2. A script that asks for it without the licence gets an error. If the script turns the error into an empty list, the report says "0 risky users". It looks like good news, and it is wrong.

## Try it

1. Start the demo with the steps in [Getting started](../../getting-started.md).
2. Switch to Brightwater Clinics in the menu at the top. This company has no Entra ID P2.
3. Open the security scanner and choose the result Unknown.
4. Open one of the controls. It says which data was missing and why.
5. Go to the dashboard and open "How this is calculated". Coverage shows how much of the assessment was possible.

## Do the same in your own scripts

Keep the status next to the data:

```powershell
try {
  $users  = Get-MgRiskyUser -All -ErrorAction Stop
  $status = 'ok'
} catch {
  $users  = $null
  $status = 'could not read'
}
```

Then decide on the status first, and count afterwards. An empty list with the status `ok` is good news. No list is a question.

Guardian does this in one place, before any control runs. See the [methodology](../../methodology.md).
