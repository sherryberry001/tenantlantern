import { CONTROL_BY_ID, DATASETS, fixLeverage } from '@guardian/core';
import { Empty, Notice, PageHeader } from '@guardian/ui';
import { Waypoints } from 'lucide-react';
import { RiskMap } from '@/components/risk-map';
import { DataGaps } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Intelligence graph' };
export default async function Graph({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ risk?: string }> }) {
  const v = await loadTenant(params), { risk } = await searchParams, g = v.graph;
  if (!v.latest || !g) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const titles = Object.fromEntries([...CONTROL_BY_ID].map(([id, c]) => [id, c.title])), sources = Object.fromEntries(Object.entries(DATASETS).map(([k, d]) => [k, d.label]));
  return (
    <>
      <PageHeader title="Intelligence graph" lead="Where separate weaknesses meet, why the combination matters, and which single fix breaks it." />
      <DataGaps a={v.latest.assessment} keys={['users', 'mfaRegistration', 'roleAssignments', 'applications', 'servicePrincipals', 'riskyUsers', 'groups', 'siteSharing', 'skus']} />
      {g.nodes.length ? <RiskMap key={risk} graph={g} titles={titles} sources={sources} base={v.base} initial={risk ?? null} leverage={fixLeverage(g.chains).slice(0, 5)} /> : <Empty icon={Waypoints} title="No relationships to show">The latest assessment did not collect any related objects.</Empty>}
      <div className="mt-4"><Notice>Every line comes from a collected record. Guardian does not guess about access it has not seen, so nested sharing, item permissions and eligible roles may be missing. The map shows relationships, not proven attacks.</Notice></div>
    </>
  );
}
