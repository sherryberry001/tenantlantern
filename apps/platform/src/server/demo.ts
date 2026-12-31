import 'server-only';
import { type Datasets, ownerReview, reviewOverview } from '@lantern/core';
import { generateDatasets, HISTORY_STEPS, PROFILES } from '@lantern/demo';
import { eq } from 'drizzle-orm';
import { inTenant, type Db } from '@/db/client';
import { accessReviewRounds, accessReviews, changeLog, remediation, remediationEvents, schedules, tenantAccess, tenants, users, workspaces, type Role } from '@/db/schema';
import { storeAssessment } from './assess';
import { nextRun } from './jobs';
import { audit, notify } from './repo';

/** Loaded only when LANTERN_MODE is demo. Everything here is fictional. */
export const DEMO: { workspaceId: string; people: { id: string; name: string; email: string; role: Role }[] } = {
  workspaceId: 'd0000000-0000-4000-a000-000000000001',
  people: [
    { id: 'd0000000-0000-4000-a000-000000000011', name: 'Mira Sandoval', email: 'mira@lantern-demo.example', role: 'owner' },
    { id: 'd0000000-0000-4000-a000-000000000012', name: 'Jonah Adeyemi', email: 'jonah@lantern-demo.example', role: 'admin' },
    { id: 'd0000000-0000-4000-a000-000000000013', name: 'Tess Lindgren', email: 'tess@lantern-demo.example', role: 'analyst' },
    { id: 'd0000000-0000-4000-a000-000000000014', name: 'Ravi Castellan', email: 'ravi@lantern-demo.example', role: 'viewer' },
  ],
};
export async function seedDemo(db: Db, now = new Date()) {
  const [found] = await db.select().from(workspaces).where(eq(workspaces.id, DEMO.workspaceId));
  if (found) return;
  await db.insert(workspaces).values({ id: DEMO.workspaceId, name: 'Lantern demo workspace', settings: { aiEnabled: true } });
  await db.insert(users).values(DEMO.people.map((p) => ({ ...p, workspaceId: DEMO.workspaceId })));
  for (const p of PROFILES) {
    const scope = { workspaceId: DEMO.workspaceId, tenantId: p.id };
    await db.insert(tenants).values({ id: p.id, workspaceId: DEMO.workspaceId, name: p.name, domain: p.domain, mode: 'demo', settings: { prices: p.prices, currency: 'USD', reviewMonths: 6 } });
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
      // Somebody has started on one of the changes to look at.
      const high = (await tx.select().from(changeLog).where(eq(changeLog.priority, 'high'))).sort((a, b) => a.id - b.id), look = high.length > 1 ? high.at(-1) : undefined;
      if (look) await tx.update(changeLog).set({ answer: 'look', answeredBy: tess!.name, answeredAt: now, note: 'Asked the service desk' }).where(eq(changeLog.id, look.id));
      const read = generateDatasets(p, now), day = (d: number) => new Date(now.getTime() + d * 86_400_000), owners = (reviewOverview(read, now, 90)?.owners ?? []).flatMap((o) => { const r = ownerReview(read, o.id, now, 90)!, keys = r.spaces.flatMap((s) => s.people.map((x) => `${s.id.slice(6)}/${x.id}`)); return keys.length > 3 ? [{ o, keys }] : []; });
      // The first owner in the list is left alone, so that a visitor can start there.
      const [, still, late, waiting, again] = owners, row = (x: (typeof owners)[number], sent: number, dueIn: number) => ({ tenantId: p.id, owner: x.o.id, ownerName: x.o.name, sentAt: day(sent), dueDate: due(dueIn) });
      if (still && late && waiting) await tx.insert(accessReviews).values([{ ...row(still, -20, -6), answeredAt: day(-9), remove: still.keys.slice(0, 2), keep: still.keys.length - 2 }, row(late, -20, -6), row(waiting, -3, 11)]);
      if (waiting) await tx.insert(accessReviewRounds).values({ ...row(waiting, -200, -186), answeredAt: day(-190), keep: waiting.keys.length - 1, listed: waiting.keys.slice(1) });
      if (again) await tx.insert(accessReviews).values({ ...row(again, -210, -196), answeredAt: day(-198), keep: again.keys.length - 1, listed: again.keys.slice(1) });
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
