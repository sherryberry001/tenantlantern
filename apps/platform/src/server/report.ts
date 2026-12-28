import 'server-only';
import { analyseLicences, buildReport, buildRiskGraph, type ReportDocument, type ReportKind } from '@guardian/core';
import { users } from '@/db/schema';
import { datasetsOf, latest, settingsOf, workItems } from './repo';
import type { TenantContext } from './session';

export async function loadReport(c: TenantContext, kind: ReportKind): Promise<ReportDocument | null> {
  return c.run(async (tx) => {
    const l = await latest(tx);
    if (!l) return null;
    const d = await datasetsOf(tx, l.assessment.id), s = settingsOf(c.tenant.settings), at = l.assessment.assessedAt;
    const names = new Map((await tx.select().from(users)).map((u) => [u.id, u.name]));
    return buildReport(kind, {
      tenant: c.tenant.name, demo: c.tenant.mode === 'demo', assessedAt: at.toISOString(), generatedAt: new Date().toISOString(), currency: c.tenant.settings.currency ?? 'USD', results: l.results,
      chains: d ? buildRiskGraph(d, at, s).chains : [], datasetStatus: Object.fromEntries(Object.entries(l.assessment.datasetStatus).map(([k, v]) => [k, v.status])),
      licences: d?.users.data && d.skus.data ? analyseLicences(d.users.data, d.skus.data, c.tenant.settings.prices ?? {}, at, s.inactiveUserDays) : null,
      remediation: (await workItems(tx)).map((w) => ({ controlId: w.controlId, status: w.status, assignee: w.assigneeId ? names.get(w.assigneeId) ?? null : null, dueDate: w.dueDate })),
    });
  });
}
