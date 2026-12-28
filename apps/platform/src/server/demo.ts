import 'server-only';
import type { Datasets } from '@guardian/core';
import { generateDatasets, HISTORY_STEPS, PROFILES } from '@guardian/demo';
import { eq } from 'drizzle-orm';
import { inTenant, type Db } from '@/db/client';
import { remediation, remediationEvents, schedules, tenantAccess, tenants, users, workspaces, type Role } from '@/db/schema';
import { storeAssessment } from './assess';
import { nextRun } from './jobs';
import { audit, notify } from './repo';

/** Loaded only when GUARDIAN_MODE is demo. Everything here is fictional. */
export const DEMO: { workspaceId: string; people: { id: string; name: string; email: string; role: Role }[] } = {
  workspaceId: 'd0000000-0000-4000-a000-000000000001',
  people: [
    { id: 'd0000000-0000-4000-a000-000000000011', name: 'Mira Sandoval', email: 'mira@guardian-demo.example', role: 'owner' },
    { id: 'd0000000-0000-4000-a000-000000000012', name: 'Jonah Adeyemi', email: 'jonah@guardian-demo.example', role: 'admin' },
    { id: 'd0000000-0000-4000-a000-000000000013', name: 'Tess Lindgren', email: 'tess@guardian-demo.example', role: 'analyst' },
    { id: 'd0000000-0000-4000-a000-000000000014', name: 'Ravi Castellan', email: 'ravi@guardian-demo.example', role: 'viewer' },
  ],
};
export async function seedDemo(db: Db, now = new Date()) {
  const [found] = await db.select().from(workspaces).where(eq(workspaces.id, DEMO.workspaceId));
  if (found) return;
  await db.insert(workspaces).values({ id: DEMO.workspaceId, name: 'Guardian demo workspace', settings: { aiEnabled: true } });
  await db.insert(users).values(DEMO.people.map((p) => ({ ...p, workspaceId: DEMO.workspaceId })));
  for (const p of PROFILES) {
    const scope = { workspaceId: DEMO.workspaceId, tenantId: p.id };
    await db.insert(tenants).values({ id: p.id, workspaceId: DEMO.workspaceId, name: p.name, domain: p.domain, mode: 'demo', settings: { prices: p.prices, currency: 'USD' } });
    // The viewer has no access to one tenant, so that tenant-level access can be seen in the demo.
    const people = DEMO.people.filter((u) => u.role !== 'viewer' || p !== PROFILES[2]);
    await db.insert(tenantAccess).values(people.map((u) => ({ workspaceId: DEMO.workspaceId, tenantId: p.id, userId: u.id })));
    for (let step = 1; step <= HISTORY_STEPS; step++) {
      const at = new Date(now.getTime() - (HISTORY_STEPS - step) * 30 * 86_400_000 - 40 * 60_000);
      await storeAssessment(db, scope, generateDatasets(p, at, step), at, 'seed');
    }
    await inTenant(db, scope, async (tx) => {
      await tx.insert(schedules).values({ tenantId: p.id, cadence: 'weekly', nextRunAt: nextRun('weekly', now) });
      await audit(tx, { ...scope, actor: 'Mira Sandoval', action: 'tenant.connected', detail: 'Demo tenant' });
      const [, jonah, tess] = DEMO.people, due = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10);
      await tx.insert(remediation).values([
        { tenantId: p.id, controlId: 'ID-003', status: 'in_progress', assigneeId: tess!.id, dueDate: due(12) },
        { tenantId: p.id, controlId: 'APP-006', status: 'awaiting_approval', assigneeId: tess!.id, requestedBy: tess!.id, dueDate: due(5) },
        { tenantId: p.id, controlId: 'SP-003', status: 'risk_accepted', assigneeId: jonah!.id, acceptedUntil: due(120) },
      ]);
      await tx.insert(remediationEvents).values([
        { tenantId: p.id, controlId: 'ID-003', actor: tess!.name, kind: 'note', body: 'Asked group owners to confirm which guests are still active.' },
        { tenantId: p.id, controlId: 'APP-006', actor: tess!.name, kind: 'status', body: 'Requested approval. Owners proposed for every application.' },
        { tenantId: p.id, controlId: 'SP-003', actor: jonah!.name, kind: 'status', body: 'Accepted risk. The partner list changes every week, so an allow list is not practical yet.' },
      ]);
      await notify(tx, { tenantId: p.id, kind: 'info', title: 'Demo tenant ready', body: 'All people, organisations and findings are fictional.', href: `/t/${p.id}` });
    });
  }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function collectDemo(t: typeof tenants.$inferSelect, now: Date, onProgress: (p: number) => Promise<void>): Promise<Datasets> {
  const p = PROFILES.find((x) => x.id === t.id);
  if (!p) throw new Error('Unknown demo tenant.');
  for (const step of [20, 45, 70, 90]) { await onProgress(step); if (process.env.NODE_ENV !== 'test') await wait(350); }
  return generateDatasets(p, now, HISTORY_STEPS, t.settings.demoFixes ?? []);
}
