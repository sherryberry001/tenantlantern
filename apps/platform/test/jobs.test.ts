import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Connection, inTenant } from '@/db/client';
import { assessments, jobs, notifications, remediation, remediationEvents, schedules, tenants } from '@/db/schema';
import { storeAssessment } from '@/server/assess';
import { backoff, enqueueDue, nextRun, runNext } from '@/server/jobs';
import { latest } from '@/server/repo';
import { data, NOW, open, workspace } from './helpers';

// The queue is global, so these tests need a database of their own. They always use PGlite.
vi.stubEnv('TEST_DATABASE_URL', '');
let c: Connection;
beforeAll(async () => { c = await open(); }); afterAll(() => c.close());
const later = (ms: number, from = NOW) => new Date(from.getTime() + ms);

describe('schedule', () => {
  it('adds days, weeks and months, and stays inside short months', () => {
    expect(nextRun('daily', NOW).toISOString()).toBe('2027-01-16T10:00:00.000Z'); expect(nextRun('weekly', NOW).toISOString()).toBe('2027-01-22T10:00:00.000Z');
    expect(nextRun('monthly', new Date('2027-01-31T08:00:00Z')).toISOString()).toBe('2027-02-28T08:00:00.000Z'); expect(nextRun('monthly', new Date('2027-12-31T08:00:00Z')).toISOString()).toBe('2028-01-31T08:00:00.000Z');
  });
  it('queues a due schedule once', async () => {
    const w = await workspace(c, 1), tenantId = w.tenants[0]!.id;
    await c.db.insert(schedules).values({ tenantId, cadence: 'daily', nextRunAt: later(-1000) });
    await enqueueDue(c.db, NOW); await enqueueDue(c.db, NOW);
    expect(await c.db.select().from(jobs).where(eq(jobs.tenantId, tenantId))).toHaveLength(1);
    expect((await c.db.select().from(schedules))[0]!.nextRunAt).toEqual(nextRun('daily', NOW));
    await c.db.delete(jobs); await c.db.delete(schedules);
  });
});
describe('worker', () => {
  it('stores the result and links it to the job', async () => {
    const w = await workspace(c, 1), tenantId = w.tenants[0]!.id;
    await c.db.insert(jobs).values({ tenantId, trigger: 'manual', runAt: NOW });
    expect(await runNext(c.db, NOW, async () => data())).toBe(true);
    const [j] = await c.db.select().from(jobs).where(eq(jobs.tenantId, tenantId));
    expect(j).toMatchObject({ status: 'succeeded', progress: 100, attempts: 1 }); expect(j!.assessmentId).toBeTruthy();
    expect(await runNext(c.db, NOW)).toBe(false);
  });
  it('waits longer after each failure, then gives up and tells people', async () => {
    const w = await workspace(c, 1), tenantId = w.tenants[0]!.id, broken = async () => { throw new Error('Graph is down'); };
    await c.db.insert(jobs).values({ tenantId, trigger: 'manual', runAt: NOW });
    await runNext(c.db, NOW, broken);
    expect((await c.db.select().from(jobs).where(eq(jobs.tenantId, tenantId)))[0]).toMatchObject({ status: 'queued', attempts: 1, runAt: later(backoff(1)) });
    expect(await runNext(c.db, later(1000), broken)).toBe(false);
    await runNext(c.db, later(60_000), broken); await runNext(c.db, later(600_000), broken);
    expect((await c.db.select().from(jobs).where(eq(jobs.tenantId, tenantId)))[0]).toMatchObject({ status: 'failed', attempts: 3, error: 'Graph is down', assessmentId: null });
    expect((await inTenant(c.db, w.scope(0), (tx) => tx.select().from(notifications))).map((n) => n.title)).toEqual(['Assessment failed']);
    expect(await inTenant(c.db, w.scope(0), (tx) => tx.select().from(assessments))).toEqual([]);
  });
  it('picks up a job whose worker disappeared', async () => {
    const w = await workspace(c, 1), tenantId = w.tenants[0]!.id;
    await c.db.insert(jobs).values({ tenantId, trigger: 'manual', status: 'running', attempts: 1, runAt: NOW, heartbeatAt: later(-60_000) });
    expect(await runNext(c.db, NOW, async () => data())).toBe(false);
    expect(await runNext(c.db, later(10 * 60_000), async () => data())).toBe(true);
    expect((await c.db.select().from(jobs).where(eq(jobs.tenantId, tenantId)))[0]).toMatchObject({ status: 'succeeded', attempts: 2 });
  });
  it('allows one active job per tenant', async () => {
    const w = await workspace(c, 1), row = { tenantId: w.tenants[0]!.id, trigger: 'manual' as const };
    await c.db.insert(jobs).values(row); await expect(c.db.insert(jobs).values(row)).rejects.toThrow(); await c.db.delete(jobs);
  });
  it('tells people about access changes to look at, unless they turned it off', async () => {
    const more = () => { const d = data(); d.roleAssignments.data = [...d.roleAssignments.data!, { id: 'n', principalId: 'p', principalName: 'New Admin', principalType: 'user', roleId: 'r', roleName: 'Exchange Administrator', scope: '/' }]; return d; };
    for (const off of [false, true]) {
      const w = await workspace(c, 1), s = w.scope(0); if (off) await c.db.update(tenants).set({ settings: { notify: { accessChanges: false } } }).where(eq(tenants.id, s.tenantId));
      await storeAssessment(c.db, s, data(), NOW, 'manual'); await storeAssessment(c.db, s, more(), later(60_000), 'manual');
      const got = (await inTenant(c.db, s, (tx) => tx.select().from(notifications))).filter((n) => n.kind === 'access'); expect(got).toHaveLength(off ? 0 : 1);
      if (!off) expect(got[0]).toMatchObject({ title: '1 access change to look at', body: 'Role given: New Admin', href: `/t/${s.tenantId}/graph?view=changes` });
    }
  });
  it('says what is wrong, tells found from worse, and leaves out what is accepted', async () => {
    const w = await workspace(c, 1), s = w.scope(0), got = async () => (await inTenant(c.db, s, (tx) => tx.select().from(notifications))).filter((n) => n.kind === 'finding'), blind = data(['PA-002']); blind.mfaRegistration = { ...blind.mfaRegistration, status: 'forbidden', data: null };
    await storeAssessment(c.db, s, data(['PA-002']), NOW, 'manual'); await storeAssessment(c.db, s, data(), later(60_000), 'manual');
    const first = await got(), summary = (await inTenant(c.db, s, latest))!.results.find((r) => r.controlId === 'PA-002')!.summary; expect(first).toHaveLength(1); expect(first[0]!.title).toMatch(/new or worse/); expect(first[0]!.body).toContain(summary);
    await storeAssessment(c.db, s, blind, later(120_000), 'manual'); await storeAssessment(c.db, s, data(), later(180_000), 'manual'); const second = await got(); expect(second).toHaveLength(2); expect(second.map((n) => n.title).join()).toMatch(/could not be checked before/);
    const x = await workspace(c, 1), o = x.scope(0); await storeAssessment(c.db, o, data(['PA-002']), NOW, 'manual'); await inTenant(c.db, o, (tx) => tx.insert(remediation).values({ tenantId: o.tenantId, controlId: 'PA-002', status: 'false_positive' }).onConflictDoNothing());
    await storeAssessment(c.db, o, data(), later(60_000), 'manual'); const status = (await inTenant(c.db, o, (tx) => tx.select().from(remediation)))[0]!.status, told = (await inTenant(c.db, o, (tx) => tx.select().from(notifications))).filter((n) => n.kind === 'finding'); expect({ status, told: told.length }).toEqual({ status: 'false_positive', told: 0 });
  });
  it('tells about a credential once, not at every assessment', async () => {
    const w = await workspace(c, 1), s = w.scope(0), soon = () => { const d = data(); d.applications.data = [{ ...d.applications.data![0]!, displayName: 'Payroll', credentials: [{ keyId: 'k', type: 'secret', startDateTime: null, endDateTime: later(20 * 86_400_000).toISOString() }] }]; return d; };
    for (const h of [0, 1, 2, 3]) await storeAssessment(c.db, s, h ? soon() : { ...soon(), applications: { ...soon().applications, data: [] } }, later(h * 3_600_000), 'manual');
    const got = (await inTenant(c.db, s, (tx) => tx.select().from(notifications))).filter((n) => n.kind === 'credential'); expect(got).toHaveLength(1); expect(got[0]).toMatchObject({ title: '1 integration can stop, with no newer credential', body: 'Payroll: runs out in 20 days', href: `/t/${s.tenantId}/coming-up` });
  });
  it('never gives a live tenant demo data', async () => {
    const w = await workspace(c, 1), tenantId = w.tenants[0]!.id;
    await c.db.update(tenants).set({ mode: 'live', entraTenantId: '11111111-1111-4111-8111-111111111111' }).where(eq(tenants.id, tenantId));
    await c.db.insert(jobs).values({ tenantId, trigger: 'manual', runAt: NOW, maxAttempts: 1 });
    await runNext(c.db, NOW);
    expect((await c.db.select().from(jobs).where(eq(jobs.tenantId, tenantId)))[0]).toMatchObject({ status: 'failed', error: 'A live tenant cannot be assessed in demo mode.' });
  });
});
describe('work items follow the evidence', () => {
  it('resolves on a pass, reopens when the problem returns, and ends expired acceptances', async () => {
    const w = await workspace(c, 1), s = w.scope(0), state = () => inTenant(c.db, s, async (tx) => Object.fromEntries((await tx.select().from(remediation)).map((r) => [r.controlId, r.status])));
    await storeAssessment(c.db, s, data(), NOW, 'manual');
    await inTenant(c.db, s, (tx) => tx.insert(remediation).values([{ tenantId: s.tenantId, controlId: 'PA-002', status: 'in_progress' }, { tenantId: s.tenantId, controlId: 'SP-001', status: 'risk_accepted', acceptedUntil: '2027-01-20' }]));
    const day = 86_400_000;
    await storeAssessment(c.db, s, data(['PA-002'], later(day)), later(day), 'manual');
    expect(await state()).toEqual({ 'PA-002': 'resolved', 'SP-001': 'risk_accepted' });
    await storeAssessment(c.db, s, data([], later(6 * day)), later(6 * day), 'manual');
    expect(await state()).toEqual({ 'PA-002': 'open', 'SP-001': 'open' });
    expect((await inTenant(c.db, s, (tx) => tx.select().from(remediationEvents))).filter((e) => e.actor === 'Lantern')).toHaveLength(3);
  });
  it('missing data never resolves anything', async () => {
    const w = await workspace(c, 1), s = w.scope(0), blind = data(['PA-002']);
    blind.mfaRegistration = { ...blind.mfaRegistration, status: 'forbidden', data: null };
    await inTenant(c.db, s, (tx) => tx.insert(remediation).values({ tenantId: s.tenantId, controlId: 'PA-002', status: 'in_progress' }));
    await storeAssessment(c.db, s, blind, NOW, 'manual');
    expect((await inTenant(c.db, s, (tx) => tx.select().from(remediation)))[0]!.status).toBe('in_progress');
  });
  it('keeps raw evidence for two assessments and follows the retention setting', async () => {
    const w = await workspace(c, 1), s = w.scope(0), day = 86_400_000;
    for (const d of [0, 1, 2]) await storeAssessment(c.db, s, data([], later(d * day)), later(d * day), 'seed');
    const rows = () => inTenant(c.db, s, (tx) => tx.select().from(assessments).orderBy(assessments.assessedAt));
    expect((await rows()).map((r) => r.datasets !== null)).toEqual([false, true, true]);
    await c.db.update(tenants).set({ settings: { retentionDays: 30 } }).where(eq(tenants.id, s.tenantId));
    await storeAssessment(c.db, s, data([], later(60 * day)), later(60 * day), 'seed');
    expect(await rows()).toHaveLength(1);
  });
});
