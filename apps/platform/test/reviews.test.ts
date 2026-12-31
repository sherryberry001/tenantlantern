import { ownerReview, reviewOverview } from '@lantern/core';
import { and, eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Connection, inTenant } from '@/db/client';
import { accessReviewRounds, accessReviews, notifications, tenants } from '@/db/schema';
import { storeAssessment } from '@/server/assess';
import { lastAnswers, reviewRounds, reviews } from '@/server/repo';
import { data, NOW, open, workspace } from './helpers';

let c: Connection; beforeAll(async () => { c = await open(); }); afterAll(() => c.close());
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

it('tells once when access is still there after an owner said no, and follows retention', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), tenantId = scope.tenantId, d = data(), o = reviewOverview(d, NOW, 90)!.owners[0]!, r = ownerReview(d, o.id, NOW, 90)!, s = r.spaces.find((x) => x.people.length > 1)!, p = s.people[0]!;
  const told = () => inTenant(c.db, scope, (tx) => tx.select().from(notifications).where(and(eq(notifications.tenantId, tenantId), like(notifications.title, '%said no to%'))));
  await storeAssessment(c.db, scope, d, NOW, 'manual');
  await inTenant(c.db, scope, (tx) => tx.insert(accessReviews).values({ tenantId, owner: o.id, ownerName: o.name, answeredAt: day(1), updatedAt: day(1), remove: [`${s.id.slice(6)}/${p.id}`] }));
  await storeAssessment(c.db, scope, d, day(2), 'scheduled'); expect((await told())[0]).toMatchObject({ title: '1 membership an owner said no to is still there', body: `${p.name} in ${s.name}` });
  await storeAssessment(c.db, scope, d, day(3), 'scheduled'); expect(await told()).toHaveLength(1);
  expect(await inTenant(c.db, scope, reviews)).toHaveLength(1);
  await c.db.update(tenants).set({ settings: { retentionDays: 30 } }).where(eq(tenants.id, tenantId)); await storeAssessment(c.db, scope, d, day(40), 'scheduled'); expect(await inTenant(c.db, scope, reviews)).toEqual([]);
});

it('forgets who was asked when retention says so, and keeps the other settings', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), of = async () => (await c.db.select().from(tenants).where(eq(tenants.id, scope.tenantId)))[0]!.settings, at = (n: number) => day(n).toISOString();
  await c.db.update(tenants).set({ settings: { retentionDays: 30, currency: 'SEK', asked: { old: { name: 'Old', at: at(0), items: [] }, kept: { name: 'Kept', at: at(0), answeredAt: at(20), items: [] } } } }).where(eq(tenants.id, scope.tenantId));
  await storeAssessment(c.db, scope, data(), day(40), 'scheduled'); const s = await of(); expect(Object.keys(s.asked!)).toEqual(['kept']); expect(s).toMatchObject({ retentionDays: 30, currency: 'SEK' });
});

it('compares with the latest answer, also while the next round is waiting', async () => {
  const w = await workspace(c, 1), scope = w.scope(0), tenantId = scope.tenantId, x = { tenantId, owner: 'user:a', ownerName: 'A' }, last = () => inTenant(c.db, scope, async (tx) => (await lastAnswers(tx, ['user:a', 'user:b'])).get('user:a'));
  expect(await inTenant(c.db, scope, (tx) => lastAnswers(tx, []))).toEqual(new Map()); expect(await last()).toBeUndefined();
  await inTenant(c.db, scope, (tx) => tx.insert(accessReviewRounds).values([{ ...x, answeredAt: day(1), listed: ['g/1'] }, { ...x, answeredAt: day(20), listed: ['g/2'], remove: ['g/3'] }])); expect(await last()).toEqual({ listed: ['g/2'], remove: ['g/3'] });
  await inTenant(c.db, scope, (tx) => tx.insert(accessReviews).values({ ...x, sentAt: day(30) })); expect((await last())!.listed).toEqual(['g/2']);
  await inTenant(c.db, scope, (tx) => tx.update(accessReviews).set({ answeredAt: day(31), listed: ['g/4'] })); expect((await last())!.listed).toEqual(['g/4']);
  expect((await inTenant(c.db, scope, (tx) => reviewRounds(tx, 'user:a'))).map((r) => r.answeredAt)).toEqual([day(20).toISOString(), day(1).toISOString()]);
  await c.db.update(tenants).set({ settings: { retentionDays: 30 } }).where(eq(tenants.id, tenantId)); await storeAssessment(c.db, scope, data(), day(40), 'scheduled'); expect(await inTenant(c.db, scope, (tx) => reviewRounds(tx, 'user:a'))).toHaveLength(1);
});
