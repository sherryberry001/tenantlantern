# Connect a tenant

You need the Admin role in Guardian, and an account in the tenant that is Global Administrator or Privileged Role Administrator.

1. Open **All tenants** and choose **Connect tenant**.
2. Sign in with the administrator account of the tenant. This proves which tenant it is.
3. Microsoft shows the permissions the collector asks for. Read them, then approve.
4. Guardian opens the tenant. Choose **Run assessment**.

Guardian stores the tenant ID and the domain. It does not store the administrator's token.

## Who can see the tenant

At first, only the person who connected it. An owner gives others access under **Tenant settings**. A role in the workspace is not enough by itself.

## More data

Risk signals and sharing links are off at the start. To use them, add the permission to the collector, consent again in the tenant, and turn the tier on under **Tenant settings**.

Think twice about sharing links. The permission it needs, `Sites.Read.All`, also allows an app to read file content. Guardian does not request content, but the permission itself is that wide.

## Disconnect

1. In Guardian, open **Tenant settings** and remove the tenant. This deletes everything stored about it.
2. In the tenant, delete the collector under **Enterprise applications**. This ends the access.
