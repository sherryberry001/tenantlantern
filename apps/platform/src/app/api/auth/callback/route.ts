import { inWorkspace } from '@/db/client';
import { users, workspaces } from '@/db/schema';
import { config, isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { checkSignIn, consumeState, redeem } from '@/server/entra';
import { binding, to } from '@/server/flow';
import { log, reason } from '@/server/log';
import { audit } from '@/server/repo';
import { session } from '@/server/session';

export async function GET(req: Request) {
  if (isDemo()) return to('/');
  const q = new URL(req.url).searchParams, db = await getDb();
  const st = await consumeState(db, q.get('state'), await binding());
  if (!st || st.kind !== 'auth' || !q.get('code')) return to('/sign-in?error=state');
  try {
    const claims = await redeem('auth', q.get('code')!, st.verifier!, st.nonce!);
    const c = checkSignIn(claims, { nonce: st.nonce!, homeTenantId: config().ENTRA_HOME_TENANT_ID! });
    if (!c.ok) { log.warn({ error: c.error, account: claims.oid, roles: claims.roles ?? [] }, 'sign-in refused'); return to(`/sign-in?error=${c.error}`); }
    const v = c.value;
    const [w] = await db.select().from(workspaces).limit(1);
    const workspaceId = w?.id ?? (await db.insert(workspaces).values({ name: 'Workspace' }).returning())[0]!.id;
    const [u] = await db.insert(users).values({ workspaceId, entraTenantId: v.tid, entraObjectId: v.oid, name: v.name, email: v.email, role: v.role })
      .onConflictDoUpdate({ target: [users.entraTenantId, users.entraObjectId], set: { name: v.name, email: v.email, role: v.role } }).returning();
    await inWorkspace(db, workspaceId, (tx) => audit(tx, { workspaceId, tenantId: null, actor: v.name, action: 'auth.signed_in' }));
    const s = await session();
    // Every field is replaced and the cookie is sealed again, so nothing remains from an earlier session.
    Object.assign(s, { userId: u!.id, workspaceId, issuedAt: Date.now() });
    await s.save();
    return to('/');
  } catch (e) { log.error({ reason: reason(e) }, 'sign-in failed'); return to('/sign-in?error=failed'); }
}
