import 'server-only';
import { and, eq, lt, lte, sql } from 'drizzle-orm';
import { inTenant, type Db } from '@/db/client';
import { jobs, schedules, tenants, type Cadence } from '@/db/schema';
import { storeAssessment } from './assess';
import { collect } from './connector';
import { log, reason } from './log';
import { audit, notify } from './repo';

/* The worker sees all tenants' queue rows, which hold no tenant content. Results are stored through inTenant. */
export const nextRun = (c: Cadence, from: Date) => {
  const d = new Date(from);
  if (c === 'monthly') { const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); }
  else d.setUTCDate(d.getUTCDate() + (c === 'weekly' ? 7 : 1));
  return d;
};
export const backoff = (attempt: number) => 30_000 * 2 ** (attempt - 1);
const STALE = 5 * 60_000;

export async function enqueueDue(db: Db, now = new Date()) {
  for (const s of await db.select().from(schedules).where(and(eq(schedules.enabled, true), lte(schedules.nextRunAt, now)))) {
    await db.insert(jobs).values({ tenantId: s.tenantId, trigger: 'scheduled' }).onConflictDoNothing();
    await db.update(schedules).set({ nextRunAt: nextRun(s.cadence, now), lastRunAt: now }).where(eq(schedules.tenantId, s.tenantId));
  }
}
/** Claims and runs one job. Safe with several workers. */
export async function runNext(db: Db, now = new Date(), gather: typeof collect = collect): Promise<boolean> {
  await db.update(jobs).set({ status: 'queued' }).where(and(eq(jobs.status, 'running'), lt(jobs.heartbeatAt, new Date(now.getTime() - STALE))));
  const [j] = await db.update(jobs).set({ status: 'running', attempts: sql`${jobs.attempts} + 1`, progress: 2, heartbeatAt: now, error: null })
    .where(eq(jobs.id, sql`(select id from jobs where status = 'queued' and run_at <= ${now.toISOString()}::timestamptz order by run_at limit 1 for update skip locked)`)).returning();
  if (!j) return false;
  const [t] = await db.select().from(tenants).where(eq(tenants.id, j.tenantId));
  if (!t) return true;
  const scope = { workspaceId: t.workspaceId, tenantId: t.id };
  try {
    const data = await gather(t, now, async (p) => { await db.update(jobs).set({ progress: p, heartbeatAt: new Date() }).where(eq(jobs.id, j.id)); });
    const assessmentId = await storeAssessment(db, scope, data, now, j.trigger);
    await db.update(jobs).set({ status: 'succeeded', progress: 100, assessmentId, finishedAt: new Date() }).where(eq(jobs.id, j.id));
    await inTenant(db, scope, (tx) => audit(tx, { ...scope, actor: 'Guardian', action: 'assessment.completed', detail: `${j.trigger} run` }));
  } catch (e) {
    const last = j.attempts >= j.maxAttempts;
    log.error({ job: j.id, attempt: j.attempts, reason: reason(e) }, 'assessment failed');
    await db.update(jobs).set({ status: last ? 'failed' : 'queued', error: reason(e), runAt: new Date(now.getTime() + backoff(j.attempts)), finishedAt: last ? new Date() : null }).where(eq(jobs.id, j.id));
    if (last) await inTenant(db, scope, async (tx) => {
      await audit(tx, { ...scope, actor: 'Guardian', action: 'assessment.failed', detail: `After ${j.attempts} attempts` });
      if (t.settings.notify?.failedJobs !== false) await notify(tx, { tenantId: t.id, kind: 'failure', title: 'Assessment failed', body: `Stopped after ${j.attempts} attempts.`, href: `/t/${t.id}/automation` });
    });
  }
  return true;
}
const g = globalThis as typeof globalThis & { __guardianWorker?: boolean };
export function startWorker(getDb: () => Promise<Db>) {
  if (g.__guardianWorker) return;
  g.__guardianWorker = true;
  let lastSchedule = 0;
  const tick = async () => {
    try {
      const db = await getDb();
      if (Date.now() - lastSchedule > 30_000) { lastSchedule = Date.now(); await enqueueDue(db); }
      while (await runNext(db)) { /* drain the queue */ }
    } catch (e) { log.error({ reason: reason(e) }, 'worker error'); }
    setTimeout(tick, 1000).unref();
  };
  void tick();
}
