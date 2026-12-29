import { ownerReview, reviewOverview } from '@lantern/core';
import { and, eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Connection, inTenant } from '@/db/client';
import { accessReviews, notifications, tenants } from '@/db/schema';
import { storeAssessment } from '@/server/assess';
import { reviews } from '@/server/repo';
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
