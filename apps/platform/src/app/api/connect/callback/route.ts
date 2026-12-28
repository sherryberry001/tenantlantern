import { and, eq } from 'drizzle-orm';
import { inTenant, inWorkspace } from '@/db/client';
import { tenantAccess, tenants } from '@/db/schema';
import { isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { adminConsentUrl, checkTenantAdmin, consumeState, createState, redeem } from '@/server/entra';
import { binding, to } from '@/server/flow';
import { log, reason } from '@/server/log';
import { audit } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { requireViewer } from '@/server/session';

/**
 * Step 1: an administrator signs in to the tenant, which proves which tenant it is.
 * Step 2: admin consent for that same tenant. The tenant ID in the redirect alone is never trusted.
 */
export async function GET(req: Request) {
  if (isDemo()) return to('/tenants');
  const v = await requireViewer(), q = new URL(req.url).searchParams, db = await getDb(), b = await binding();
  const st = await consumeState(db, q.get('state'), b);
  if (!st || st.userId !== v.id || !atLeast(v.role, 'admin')) return to('/tenants?error=state');
  try {
    if (st.kind === 'connect' && q.get('code')) {
      const c = checkTenantAdmin(await redeem('connect', q.get('code')!, st.verifier!, st.nonce!), st.nonce!);
      if (!c.ok) return to(`/tenants?error=${c.error}`);
      return Response.redirect(adminConsentUrl(c.value.tid, await createState(db, { kind: 'consent', userId: v.id, ...c.value }, b!)), 303);
    }
    if (st.kind !== 'consent' || q.get('admin_consent') !== 'True' || q.get('tenant')?.toLowerCase() !== st.tid) return to('/tenants?error=consent');
    const id = await inWorkspace(db, v.workspaceId, async (tx) => {
      const [had] = await tx.select().from(tenants).where(and(eq(tenants.entraTenantId, st.tid!), eq(tenants.workspaceId, v.workspaceId)));
      const t = had ?? (await tx.insert(tenants).values({ workspaceId: v.workspaceId, name: st.domain!, domain: st.domain!, entraTenantId: st.tid!, mode: 'live' }).returning())[0]!;
      await tx.insert(tenantAccess).values({ workspaceId: v.workspaceId, tenantId: t.id, userId: v.id }).onConflictDoNothing();
      return t.id;
    });
    await inTenant(db, { workspaceId: v.workspaceId, tenantId: id }, (tx) => audit(tx, { workspaceId: v.workspaceId, tenantId: id, actor: v.name, action: 'tenant.connected', detail: st.domain }));
    return to(`/t/${id}`);
  } catch (e) { log.error({ reason: reason(e) }, 'tenant connection failed'); return to('/tenants?error=failed'); }
}
