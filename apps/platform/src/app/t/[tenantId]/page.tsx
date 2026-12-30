import { CATEGORY_LABELS, CONTROL_BY_ID, type Category, DATASETS, type DatasetKey, fixLeverage, prioritise, readyJobs, score, SEVERITIES } from '@lantern/core';
import { cn, Meter, Mono, PageHeader, Panel, Pill, Severity, Stat, StatRow } from '@lantern/ui';
import Link from 'next/link';
import { Trend } from '@/components/charts';
import { RunButton } from '@/components/run-button';
import { ReadyJobs } from '@/components/ready-jobs';
import { ago, DataGaps, FindingList, ScoreDetails, when } from '@/components/shared';
import { history, workItems } from '@/server/repo';
import { loadTenant, NoAssessment } from '@/server/view';

export default async function Dashboard({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params);
  if (!v.latest || !v.graph) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const { assessment: a, results } = v.latest, s = a.scores, open = prioritise(results), total = score(results);
  const { past, work } = await v.c.run(async (tx) => ({ past: await history(tx, 24), work: await workItems(tx) }));
  const prev = past[1], delta = prev && s.overall !== null && prev.scores.overall !== null ? s.overall - prev.scores.overall : null;
  const lead = fixLeverage(v.graph.chains).slice(0, 4), lic = results.filter((r) => CONTROL_BY_ID.get(r.controlId)!.category === 'licensing' && r.status === 'WARNING').length;
  const ds = Object.entries(a.datasetStatus) as [DatasetKey, (typeof a.datasetStatus)[DatasetKey]][], ok = ds.filter(([, d]) => d.status === 'ok').length;
  const done = work.filter((w) => w.status === 'resolved').length, active = work.filter((w) => ['in_progress', 'awaiting_approval', 'approved'].includes(w.status)).length;
  const cats = (Object.keys(CATEGORY_LABELS) as Category[]).filter((c) => c in s.categories);
  return (
    <>
      <PageHeader title={v.c.tenant.name} lead={<>Assessed {ago(a.assessedAt)}. {ok} of {ds.length} data sources are complete.</>}><RunButton tenantId={v.c.tenant.id} jobId={v.jobId} canRun={v.canEdit} /></PageHeader>
      <DataGaps a={a} keys={ds.map(([k]) => k)} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[17rem_1fr]">
        <Panel bodyClass="flex h-full flex-col">
          <h2 className="text-sm text-ink-2">Security posture</h2>
          <p className="mt-1 text-6xl font-semibold tracking-tight">{s.overall ?? 'n/a'}<span className="ml-1 text-base font-normal text-ink-3">of 100</span></p>
          <p className="mt-1 text-sm text-ink-2">{delta === null ? 'First assessment.' : delta === 0 ? 'No change since the previous assessment.' : <><span className={delta > 0 ? 'text-good' : 'text-critical'}>{delta > 0 ? `Up ${delta}` : `Down ${-delta}`}</span> since the previous assessment.</>} Coverage {s.coverage}%.</p>
          <dl className="my-4 space-y-1.5 border-y py-3">{SEVERITIES.map((x) => <div key={x} className="flex items-center justify-between"><dt><Link href={`${v.base}/findings?severity=${x}`} className="hover:underline"><Severity level={x} /></Link></dt><dd className="font-medium tabular-nums">{s.severity[x]}</dd></div>)}</dl>
          <ScoreDetails s={total} />
        </Panel>
        <Panel title="Score over time" note="Each point is a stored assessment."><Trend points={[...past].reverse().map((h) => ({ date: h.assessedAt.toISOString(), security: h.scores.overall, copilot: h.scores.copilot, coverage: h.scores.coverage }))} /></Panel>
      </div>
      <StatRow className="my-4">
        <Stat Link={Link} href={`${v.base}/copilot`} label="Copilot readiness" value={s.copilot ?? 'n/a'} note={`Coverage ${s.copilotCoverage}%`} />
        <Stat Link={Link} href={`${v.base}/graph`} label="Combined risks" value={v.graph.chains.length} note="Weaknesses that meet in one place" />
        <Stat Link={Link} href={`${v.base}/remediation`} label="Work in progress" value={active} note={`${done} resolved`} />
        <Stat Link={Link} href={`${v.base}/findings?status=UNKNOWN`} label="Not assessed" value={s.counts.UNKNOWN + s.counts.ERROR} note="Never counted as passed" />
        <Stat Link={Link} href={`${v.base}/licences`} label="Licence findings" value={lic} note="Estimated savings inside" />
      </StatRow>
      {v.datasets && <ReadyJobs jobs={readyJobs(v.datasets, v.now, v.settings)} base={v.base} />}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="What to fix first" action={<Link href={`${v.base}/findings`} className="text-sm text-accent hover:underline">All {open.length} findings</Link>}><FindingList results={open} base={v.base} limit={10} /></Panel>
        <div className="space-y-4">
          <Panel title="Fixes that break the most risks" note="From the intelligence graph.">
            {lead.length ? <ol className="space-y-3">{lead.map((l) => <li key={l.controlId}><Link href={`${v.base}/findings/${l.controlId}`} className="group block"><span className="flex justify-between gap-3"><span className="font-medium group-hover:underline">{CONTROL_BY_ID.get(l.controlId)!.title}</span><Mono className="shrink-0">{l.controlId}</Mono></span><span className="text-sm text-ink-2">Breaks {l.chains} of {v.graph!.chains.length} combined risks</span></Link></li>)}</ol> : <p className="text-sm text-ink-2">No combined risks were found.</p>}
          </Panel>
          <Panel title="Score by area"><ul className="space-y-2.5">{cats.map((c) => <li key={c}><Link href={`${v.base}/findings?category=${encodeURIComponent(CATEGORY_LABELS[c])}`} className="block hover:underline"><span className="mb-1 flex justify-between text-sm"><span>{CATEGORY_LABELS[c]}</span><span className="font-medium tabular-nums">{s.categories[c] ?? 'Not assessed'}</span></span><Meter value={s.categories[c] ?? null} label={CATEGORY_LABELS[c]} /></Link></li>)}</ul></Panel>
        </div>
      </div>
      <Panel className="mt-4" title="Data freshness" note={`Collected ${when(a.assessedAt)}. Engine ${a.engineVersion}.`}>
        <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">{ds.map(([k, d]) => <li key={k} className="flex items-center justify-between gap-3 text-sm"><span className="truncate">{DATASETS[k].label}</span><Pill tone={d.status === 'ok' ? 'good' : d.status === 'error' ? 'critical' : 'muted'} className={cn('capitalize')}>{d.status === 'ok' ? 'Complete' : d.status.replace('_', ' ')}</Pill></li>)}</ul>
      </Panel>
    </>
  );
}
