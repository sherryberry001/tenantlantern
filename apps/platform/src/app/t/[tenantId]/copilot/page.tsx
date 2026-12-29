import { CONTROL_BY_ID, copilotScore, prioritise } from '@lantern/core';
import { buttonClass, Meter, Notice, PageHeader, Panel } from '@lantern/ui';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { CopilotPeopleView } from '@/components/copilot-people-view';
import { DataGaps, FindingList, Tabs } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';
import type { DatasetKey } from '@lantern/core';

export const metadata = { title: 'Copilot readiness' };
export default async function Copilot({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string; size?: string }> }) {
  const v = await loadTenant(params), q = await searchParams, people = q.view === 'people';
  if (!v.latest || !v.graph) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const rel = v.latest.results.filter((r) => CONTROL_BY_ID.get(r.controlId)!.copilot), s = copilotScore(v.latest.results), open = prioritise(rel), chains = v.graph.chains.filter((c) => c.affectsCopilot);
  const sku = v.datasets?.skus.data?.find((x) => /copilot/i.test(x.skuPartNumber)), keys = [...new Set(rel.flatMap((r) => CONTROL_BY_ID.get(r.controlId)!.datasets))] as DatasetKey[];
  const verdict = s.value === null ? 'Not enough data' : s.value >= 80 ? 'Ready for a wider rollout' : s.value >= 55 ? 'Ready for a pilot group' : 'Fix oversharing and identity first';
  return (
    <>
      <PageHeader title="Copilot readiness" lead="Copilot can use everything a user has access to. This shows what to tidy up before more people get it."><a href={`/api${v.base}/reports/copilot.pdf`} className={buttonClass()}><Download />PDF report</a></PageHeader>
      <Tabs base={`${v.base}/copilot`} current={people ? 'people' : 'tenant'} items={[{ key: 'tenant', label: 'Tenant' }, { key: 'people', label: 'People' }]} />
      {people && v.datasets ? <><DataGaps a={v.latest.assessment} keys={['users', 'mfaRegistration', 'groups', 'skus']} /><CopilotPeopleView datasets={v.datasets} base={v.base} now={v.now} settings={v.settings} size={q.size} /></> : <>
      <DataGaps a={v.latest.assessment} keys={keys} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[17rem_1fr]">
        <Panel bodyClass="flex h-full flex-col"><h2 className="text-sm text-ink-2">Readiness</h2><p className="mt-1 text-6xl font-semibold tracking-tight">{s.value ?? 'n/a'}<span className="ml-1 text-base font-normal text-ink-3">of 100</span></p><p className="mt-2 font-medium">{verdict}</p><p className="mt-1 text-sm text-ink-2">Coverage {s.coverage}%. {sku ? `${sku.consumed} of ${sku.enabled} Copilot licences are assigned.` : 'The tenant has no Copilot licences yet.'}</p></Panel>
        <Panel title="Readiness by area" note="Weighted mean. Oversharing counts most."><ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{s.pillars.map((p) => <li key={p.pillar}><p className="mb-1 flex justify-between gap-3"><span className="font-medium">{p.label} <span className="font-normal text-ink-3">{p.weight}%</span></span><span className="font-medium">{p.score.value ?? 'Not assessed'}</span></p><Meter value={p.score.value} label={p.label} /><p className="mt-1 text-xs text-ink-2">{p.why}</p></li>)}</ul></Panel>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Panel title="Improvement plan" note="Ordered by severity and number of affected objects."><FindingList results={open} base={v.base} /></Panel>
        <div className="space-y-4"><Panel title="Combined risks that reach Copilot">{chains.length ? <ul className="space-y-3">{chains.slice(0, 6).map((c) => <li key={c.id}><Link href={`${v.base}/graph?risk=${encodeURIComponent(c.id)}`} className="font-medium hover:underline">{c.title}</Link><p className="text-sm text-ink-2">{c.why}</p></li>)}</ul> : <p className="text-sm text-ink-2">None were found in the collected data.</p>}</Panel>
        <Notice title="An independent assessment">The score is Lantern&apos;s own method. It is not a Microsoft certification. File content, labels on files and DLP policies are not checked.</Notice></div>
      </div>
      </>}
    </>
  );
}
