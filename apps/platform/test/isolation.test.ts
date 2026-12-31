import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Connection, inTenant, inWorkspace } from '@/db/client';
import { accessReviewRounds, accessReviews, assessments, auditLog, changeLog, jobs, notifications, remediation, remediationEvents, results, schedules, tenantAccess, tenants, users, workspaces } from '@/db/schema';
import { storeAssessment } from '@/server/assess';
import { applicationsOf, assessment, audit, auditEntries, datasetsOf, history, notify, workItems } from '@/server/repo';
import { data, NOW, open, workspace } from './helpers';

let c: Connection, a: Awaited<ReturnType<typeof workspace>>, b: Awaited<ReturnType<typeof workspace>>, secretRun: string;
const TENANT_TABLES = { assessments, results, remediation, remediation_events: remediationEvents, notifications, schedules, jobs, access_reviews: accessReviews, access_review_rounds: accessReviewRounds, change_log: changeLog } as const;
/** Drizzle wraps database errors, so the useful text is in the cause. */
const refused = async (p: Promise<unknown>, text: RegExp) => { const e = await p.then(() => null, (x: Error) => x); expect(e, 'the statement was allowed').not.toBeNull(); expect(`${e!.message} ${(e!.cause as Error | undefined)?.message}`).toMatch(text); };

beforeAll(async () => {
  c = await open(); a = await workspace(c); b = await workspace(c, 1);
  // Tenant 1 of workspace A holds one row in every table.
  secretRun = await storeAssessment(c.db, a.scope(0), data(), NOW, 'seed');
  await inTenant(c.db, a.scope(0), async (tx) => {
    const tenantId = a.tenants[0]!.id;
    await tx.insert(remediation).values({ tenantId, controlId: 'PA-002' });
    await tx.insert(remediationEvents).values({ tenantId, controlId: 'PA-002', actor: 'x', kind: 'note', body: 'secret' });
    await notify(tx, { tenantId, kind: 'info', title: 'secret', body: '', href: '/' });
    await tx.insert(schedules).values({ tenantId, cadence: 'weekly', enabled: false, nextRunAt: NOW });
    await tx.insert(jobs).values({ tenantId, trigger: 'manual', status: 'succeeded' });
    await tx.insert(accessReviews).values({ tenantId, owner: 'user:x', ownerName: 'secret' });
    await tx.insert(accessReviewRounds).values({ tenantId, owner: 'user:x', ownerName: 'secret', answeredAt: NOW });
    await tx.insert(changeLog).values({ tenantId, seenAt: NOW, since: NOW, priority: 'high', what: 'Role given', who: 'secret', detail: 'secret' });
    await audit(tx, { ...a.scope(0), actor: 'x', action: 'secret' });
  });
});
afterAll(() => c.close());

describe('tenant isolation', () => {
  it('the owner of the data can read it', async () => {
    for (const [name, t] of Object.entries(TENANT_TABLES)) expect((await inTenant(c.db, a.scope(0), (tx) => tx.select().from(t))).length, name).toBeGreaterThan(0);
    expect(await inTenant(c.db, a.scope(0), (tx) => applicationsOf(tx, secretRun))).toEqual(JSON.parse(JSON.stringify(data().applications)));
  });
  it.each(['another tenant in the same workspace', 'a tenant in another workspace', 'the workspace without a tenant'])('reads nothing as %s', async (who) => {
    const run = <T>(fn: Parameters<typeof inTenant<T>>[2]) => (who.startsWith('another') ? inTenant(c.db, a.scope(1), fn) : who.startsWith('a tenant') ? inTenant(c.db, b.scope(0), fn) : inWorkspace(c.db, a.workspaceId, fn));
    for (const [name, t] of Object.entries(TENANT_TABLES)) {
      expect(await run((tx) => tx.select().from(t)), name).toEqual([]);
      const raw = await run((tx) => tx.execute(sql`select * from ${sql.identifier(name)} where tenant_id = ${a.tenants[0]!.id}`));
      expect((raw as unknown as { rows: unknown[] }).rows, `raw ${name}`).toEqual([]);
    }
    expect(await run((tx) => assessment(tx, secretRun))).toBeNull();
    expect(await run((tx) => datasetsOf(tx, secretRun))).toBeNull(); expect(await run((tx) => applicationsOf(tx, secretRun))).toBeNull();
    expect(await run((tx) => history(tx))).toEqual([]);
    expect(await run((tx) => workItems(tx))).toEqual([]);
    expect((await run((tx) => auditEntries(tx))).some((e) => e.action === 'secret')).toBe(false);
  });
  it('writes to another tenant change nothing or are refused', async () => {
    const other = a.scope(1), target = a.tenants[0]!.id;
    await inTenant(c.db, other, async (tx) => { await tx.update(remediation).set({ status: 'resolved' }); await tx.delete(assessments).where(eq(assessments.id, secretRun)); });
    expect((await inTenant(c.db, a.scope(0), workItems))[0]!.status).toBe('open');
    expect(await inTenant(c.db, a.scope(0), (tx) => assessment(tx, secretRun))).not.toBeNull();
    await refused(inTenant(c.db, other, (tx) => tx.insert(remediation).values({ tenantId: target, controlId: 'ID-001' })), /row-level security/);
    await refused(inTenant(c.db, other, (tx) => tx.insert(accessReviews).values({ tenantId: target, owner: 'user:y', ownerName: 'y' })), /row-level security/);
    await refused(inTenant(c.db, other, (tx) => tx.insert(accessReviewRounds).values({ tenantId: target, owner: 'user:y', ownerName: 'y', answeredAt: NOW })), /row-level security/);
    await inTenant(c.db, other, (tx) => tx.update(changeLog).set({ answer: 'expected' })); expect((await inTenant(c.db, a.scope(0), (tx) => tx.select().from(changeLog)))[0]!.answer).toBeNull();
    await refused(inTenant(c.db, other, (tx) => tx.insert(changeLog).values({ tenantId: target, seenAt: NOW, since: NOW, priority: 'high', what: 'x', who: 'x', detail: 'x' })), /row-level security/);
    await refused(inTenant(c.db, other, (tx) => tx.insert(jobs).values({ tenantId: target, trigger: 'manual' })), /row-level security/);
  });
  it('workspaces cannot see each other', async () => {
    const seen = await inWorkspace(c.db, b.workspaceId, async (tx) => ({ w: await tx.select().from(workspaces), t: await tx.select().from(tenants), u: await tx.select().from(users), x: await tx.select().from(tenantAccess) }));
    expect(seen.w.map((x) => x.id)).toEqual([b.workspaceId]); expect(seen.t.map((x) => x.id)).toEqual([b.tenants[0]!.id]); expect(seen.u.map((x) => x.id)).toEqual([b.user.id]);
    await refused(inWorkspace(c.db, b.workspaceId, (tx) => tx.insert(tenantAccess).values({ workspaceId: a.workspaceId, tenantId: a.tenants[0]!.id, userId: b.user.id })), /row-level security/);
  });
  it('an unknown or empty scope sees nothing', async () => {
    expect(await inWorkspace(c.db, randomUUID(), (tx) => tx.select().from(tenants))).toEqual([]);
    expect(await inTenant(c.db, { workspaceId: a.workspaceId, tenantId: '' }, (tx) => tx.select().from(assessments))).toEqual([]);
  });
  it('request code cannot leave the restricted role, read sign-in state or edit the audit log', async () => {
    await refused(inTenant(c.db, a.scope(0), (tx) => tx.execute(sql`select * from login_states`)), /permission denied/);
    await refused(inTenant(c.db, a.scope(0), (tx) => tx.delete(auditLog)), /permission denied/);
    await refused(inTenant(c.db, a.scope(0), (tx) => tx.update(auditLog).set({ detail: 'changed' })), /permission denied/);
    await refused(inTenant(c.db, a.scope(0), (tx) => tx.execute(sql`alter table assessments disable row level security`)), /must be owner/);
  });
  it('the scope ends with the transaction', async () => {
    await inTenant(c.db, a.scope(0), async () => undefined);
    const r = (await c.db.execute(sql`select current_user::text as u, coalesce(current_setting('app.tenant_id', true), '') as t`)) as unknown as { rows: { u: string; t: string }[] };
    expect(r.rows[0]!.u).not.toBe('lantern_app'); expect(r.rows[0]!.t).toBe('');
  });
});
