import 'server-only';
import { buildRiskGraph, type Datasets } from '@guardian/core';
import { Empty } from '@guardian/ui';
import { Radar } from 'lucide-react';
import { RunButton } from '@/components/run-button';
import { activeJob, datasetsOf, latest, settingsOf } from './repo';
import { atLeast } from './roles';
import { requireTenant, type TenantContext } from './session';

/** Everything a tenant page needs from the latest assessment. */
export async function loadTenant(params: Promise<{ tenantId: string }>) {
  const c = await requireTenant((await params).tenantId);
  const x = await c.run(async (tx) => { const l = await latest(tx); return { l, d: l ? await datasetsOf(tx, l.assessment.id) : null, job: await activeJob(tx) }; });
  const settings = settingsOf(c.tenant.settings), now = x.l?.assessment.assessedAt ?? new Date();
  return { c, base: `/t/${c.tenant.id}`, settings, now, jobId: x.job?.id ?? null, canEdit: atLeast(c.viewer.role, 'analyst'), latest: x.l, datasets: x.d as Datasets | null, graph: x.d ? buildRiskGraph(x.d, now, settings) : null };
}
export function NoAssessment({ c, jobId }: { c: TenantContext; jobId: string | null }) {
  return <Empty icon={Radar} title="No assessment yet" action={<RunButton tenantId={c.tenant.id} jobId={jobId} canRun={atLeast(c.viewer.role, 'analyst')} />}>Run the first assessment to see results for {c.tenant.name}. It only reads data.</Empty>;
}
