# HTTP API

These are the endpoints the application uses itself. They need a signed-in session with access to the tenant, and there are no API keys yet. The format can change before version 1.0.

| Method and path | Answer |
|---|---|
| `GET /api/health` | `{"status":"ok"}`, or 503 when the database is down. No sign-in |
| `GET /api/t/{tenantId}/reports/{kind}.{format}` | A report. Format is `pdf`, `docx`, `csv` or `json` |
| `GET /api/t/{tenantId}/jobs/{jobId}` | Status and progress of an assessment |
| `GET /api/t/{tenantId}/search?q={text}` | Matching objects, at least two characters |
| `POST /api/t/{tenantId}/assistant` | An answer to `{"question":"..."}`. At most 20 a minute per person |

Report kinds are `executive`, `monthly`, `technical`, `copilot`, `sharepoint`, `licensing`, `compliance`, `remediation` and `handbook`.

A tenant that does not exist and a tenant you have no access to give the same 404. A POST request has to come from the same address as the application.

## Example

With the demo running:

```bash
curl -o report.json http://localhost:3200/api/t/7a1d0c52-3f64-4b0e-9a11-0d5e6c2b8f01/reports/executive.json
```
