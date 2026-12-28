# App registrations

Live mode uses two app registrations. One signs people in and has no access to tenant data. The other collects data and cannot sign anyone in. A leak of one does not give the rights of the other.

Create both in your own tenant, called the home tenant here.

## 1. Sign-in

1. Create an app registration. Choose **Accounts in any organizational directory**, since administrators sign in from the tenants they connect.
2. Add two web redirect addresses: `<your address>/api/auth/callback` and `<your address>/api/connect/callback`.
3. Create a client secret.
4. Open **Manifest** and set `groupMembershipClaims` to `DirectoryRole`. The ID token then contains the `wids` claim with the person's directory roles. Guardian uses it to check that the person connecting a tenant is an administrator there.
5. Under **App roles**, create four roles for users, with exactly these values:

| Value | Can do |
|---|---|
| `Guardian.Viewer` | Read results and reports |
| `Guardian.Analyst` | Also run assessments, work on findings and set prices |
| `Guardian.Admin` | Also approve changes, accept risk, connect tenants and change limits |
| `Guardian.Owner` | Also give access, set retention, delete data and turn AI on or off |

6. Under **Enterprise applications**, open the app, require assignment, and give people a role.

Only accounts in the home tenant with one of these roles can sign in to Guardian.

## 2. Collector

1. Create a second app registration, also for any organizational directory.
2. Add the web redirect address `<your address>/api/connect/callback`.
3. Add the application permissions you need for Microsoft Graph. Take the core tier from [Permissions](permissions.md), and add the other tiers only if you want them.
4. Upload a certificate. Do not create a client secret.

For a test you can create a certificate like this:

```bash
openssl req -x509 -newkey rsa:3072 -nodes -days 365 -subj "/CN=guardian-collector" -keyout collector.pem -out collector.crt
openssl x509 -in collector.crt -noout -fingerprint -sha256 | cut -d= -f2 | tr -d :
```

Upload `collector.crt`. The second command prints the thumbprint. Keep `collector.pem` secret and out of Git.

## 3. Settings

| Variable | Value |
|---|---|
| `GUARDIAN_MODE` | `live` |
| `ENTRA_HOME_TENANT_ID` | Your tenant ID |
| `ENTRA_SIGNIN_CLIENT_ID`, `ENTRA_SIGNIN_CLIENT_SECRET` | From the first registration |
| `ENTRA_COLLECTOR_CLIENT_ID` | From the second registration |
| `ENTRA_COLLECTOR_CERT_PATH` | Path to `collector.pem` |
| `ENTRA_COLLECTOR_CERT_THUMBPRINT` | The SHA-256 thumbprint |

Next: [Connect a tenant](connecting-a-tenant.md).
