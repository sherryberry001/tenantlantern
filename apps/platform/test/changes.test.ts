import type { Datasets } from '@lantern/core';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Connection, inTenant } from '@/db/client';
import { changeLog, tenants } from '@/db/schema';
import { storeAssessment } from '@/server/assess';
import { comparisons, openChanges, savedChanges, settledChanges } from '@/server/repo';
import { data, NOW, open, workspace } from './helpers';

let c: Connection; beforeAll(async () => { c = await open(); }); afterAll(() => c.close());
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const off = (d: Datasets) => { const x = structuredClone(d); x.caPolicies.data!.find((p) => p.state === 'enabled')!.state = 'disabled'; return x; };
const read = <T>(scope: Parameters<typeof inTenant>[1], fn: Parameters<typeof inTenant<T>>[2]) => inTenant(c.db, scope, fn);

it('saves each change once, and keeps it when the evidence is gone', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), d = data();
  await storeAssessment(c.db, scope, d, NOW, 'manual'); expect(await read(scope, savedChanges)).toEqual([]);
  await storeAssessment(c.db, scope, off(d), day(1), 'scheduled');
  for (const n of [2, 3, 4]) await storeAssessment(c.db, scope, off(d), day(n), 'scheduled');
  const rows = await read(scope, savedChanges); expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ what: 'Policy no longer enforced', priority: 'high', seenAt: day(1), since: NOW, answer: null, logRead: true, undo: { kind: 'policyOff', policy: d.caPolicies.data!.find((p) => p.state === 'enabled')!.id } });
});
it('remembers what was compared, so that a report never calls a blind spot "no changes"', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), d = data(), dark = structuredClone(d); Object.assign(dark.groups, { status: 'forbidden', data: null });
  await storeAssessment(c.db, scope, d, NOW, 'manual'); await storeAssessment(c.db, scope, d, day(1), 'manual'); await storeAssessment(c.db, scope, dark, day(2), 'manual');
  const rows = await read(scope, (tx) => comparisons(tx, day(0))); expect(rows.map((r) => [r.previous, r.gaps?.length ?? null])).toEqual([[null, null], [NOW.toISOString(), 0], [day(1).toISOString(), 1]]);
  const late = await read(scope, (tx) => comparisons(tx, day(2))); expect(late).toHaveLength(1); expect(late[0]!.previous).toBe(day(1).toISOString());
});
it('asks until there is a final answer', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), d = data(), set = (answer: 'look' | 'expected' | 'settled') => read(scope, (tx) => tx.update(changeLog).set({ answer, answeredBy: 'x', answeredAt: NOW }));
  await storeAssessment(c.db, scope, d, NOW, 'manual'); await storeAssessment(c.db, scope, off(d), day(1), 'manual');
  const state = async () => { const o = await read(scope, openChanges); return [o.total, o.rows.length, o.lately.length, (await read(scope, (tx) => settledChanges(tx, day(1)))).size]; };
  expect(await state()).toEqual([1, 1, 0, 0]); await set('look'); expect(await state()).toEqual([1, 1, 0, 0]); await set('expected'); expect(await state()).toEqual([0, 0, 1, 1]); await set('settled'); expect(await state()).toEqual([0, 0, 1, 1]);
});
it('forgets after a year, or earlier when retention says so', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), d = data();
  await storeAssessment(c.db, scope, d, NOW, 'manual'); await storeAssessment(c.db, scope, off(d), day(1), 'manual');
  await storeAssessment(c.db, scope, off(d), day(360), 'manual'); expect(await read(scope, savedChanges)).toHaveLength(1);
  await storeAssessment(c.db, scope, off(d), day(367), 'manual'); expect(await read(scope, savedChanges)).toHaveLength(0);
  await storeAssessment(c.db, scope, d, day(368), 'manual'); expect(await read(scope, savedChanges)).toHaveLength(1);
  await c.db.update(tenants).set({ settings: { retentionDays: 30 } }).where(eq(tenants.id, scope.tenantId)); await storeAssessment(c.db, scope, d, day(400), 'manual'); expect(await read(scope, savedChanges)).toHaveLength(0);
});
it('saves nothing when there was no evidence to compare with', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), none = structuredClone(data()); for (const k of Object.keys(none)) Object.assign(none[k as keyof Datasets], { status: 'forbidden', data: null });
  await storeAssessment(c.db, scope, none, NOW, 'manual'); await storeAssessment(c.db, scope, data(), day(1), 'manual'); expect(await read(scope, savedChanges)).toEqual([]);
});
