# Azure

`infra/azure/main.bicep` sets up Guardian in live mode:

- Azure Container Apps with one replica
- Azure Database for PostgreSQL 16, reachable from the virtual network only
- Log Analytics
- A virtual network and a private DNS zone

> The template compiles, but the project has not deployed it yet. Review it before you use it. Every resource costs money.

## Before you start

1. Create the two [app registrations](entra-setup.md).
2. Build the image and push it to a registry that Container Apps can read.
3. Decide which address people will use.

## Deploy

```bash
az group create --name guardian --location swedencentral
az deployment group create --resource-group guardian --template-file infra/azure/main.bicep \
  --parameters name=guardian image=<registry>/guardian:0.5.0 baseUrl=https://guardian.contoso.com \
  signInClientId=<id> collectorClientId=<id> collectorCertThumbprint=<sha256>
```

The command asks for the secret values, so they do not end up in your shell history. Then add your domain to the container app and use the same address as `baseUrl`.

## Things to consider

- Secrets are stored in Container Apps. Move them to Key Vault if your policy says so.
- Keep one replica. The rate limit is counted per process.
- Database backups are kept for 14 days. They contain tenant data, also after you delete it in Guardian.
