import 'server-only';
import { attention, briefingBaseline, comingUp, type FleetTenant, rankTenants, type Task, tasksFor } from '@lantern/core';
import { inTenant } from '@/db/client';
import { getDb } from './db';
import { applicationsOf, history, jobHistory, latest, resultsOf, reviews, schedule, workItems } from './repo';
import { atLeast } from './roles';
import type { Viewer } from './session';

const EVERY = { daily: 1, weekly: 7, monthly: 31 } as const, SOON = 30;
/** The tenants this person has access to, the one that needs someone most first. One isolated transaction per tenant: there is no query that spans tenants. */
export async function fleet(v: Viewer, now: Date, days = 7) {
  const db = await getDb(), today = now.toISOString().slice(0, 10);
  return rankTenants(await Promise.all(v.tenants.map((t) => inTenant(db, { workspaceId: v.workspaceId, tenantId: t.id }, async (tx) => {
    const list = await history(tx, 200), a = list[0] ?? null, base = briefingBaseline(list, days), s = await schedule(tx), applications = a ? await applicationsOf(tx, a.id) : null, readable = applications && ['ok', 'partial'].includes(applications.status);
    const f: FleetTenant = {
      id: t.id, name: t.name, assessedAt: a?.assessedAt ?? null, failed: (await jobHistory(tx))[0]?.status === 'failed', every: s?.enabled ? EVERY[s.cadence] : null, score: a?.scores.overall ?? null, coverage: a?.scores.coverage ?? 0,
      results: a ? await resultsOf(tx, a) : [], before: base ? { at: base.assessedAt, results: await resultsOf(tx, base), score: base.scores.overall, coverage: base.scores.coverage } : null, work: (await workItems(tx)).map((w) => ({ controlId: w.controlId, status: w.status, assignee: null, dueDate: w.dueDate, acceptedUntil: w.acceptedUntil })),
      lateReviews: (await reviews(tx)).filter((r) => !r.answeredAt && r.dueDate && r.dueDate < today).length, stops: readable ? comingUp({ applications }, [], [], now, SOON).items.filter((i) => i.breaks) : null,
    };
    return { t, a, first: list.at(-1), f, why: attention(f, now) };
  }))));
}
/** The tasks of this person in every tenant they have access to, read the same way. */
export async function myTasks(v: Viewer, now: Date): Promise<Task[]> {
  const db = await getDb();
  const lists = await Promise.all(v.tenants.map((t) => inTenant(db, { workspaceId: v.workspaceId, tenantId: t.id }, async (tx) => {
    const work = await workItems(tx), a = work.length ? await latest(tx) : null, result = new Map(a?.results.map((r) => [r.controlId, r]));
    return work.map((w) => ({ tenantId: t.id, tenant: t.name, controlId: w.controlId, status: w.status, assigneeId: w.assigneeId, requestedBy: w.requestedBy, dueDate: w.dueDate, acceptedUntil: w.acceptedUntil, result: result.get(w.controlId) ?? null }));
  })));
  return tasksFor({ id: v.id, canApprove: atLeast(v.role, 'admin') }, lists.flat(), now.toISOString().slice(0, 10));
}
