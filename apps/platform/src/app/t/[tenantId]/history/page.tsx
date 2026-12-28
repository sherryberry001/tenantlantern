import { compareResults, CONTROL_BY_ID } from '@guardian/core';
import { buttonClass, cn, fieldClass, Mono, PageHeader, Panel, StatusPill } from '@guardian/ui';
import Link from 'next/link';
import { Trend } from '@/components/charts';
import { when } from '@/components/shared';
import { assessment, history, resultsOf } from '@/server/repo';
import { loadTenant, NoAssessment } from '@/server/view';

const KIND = { new: 'New', worse: 'Worse', better: 'Better', resolved: 'Resolved', visibility: 'Visibility changed' } as const;
export const metadata = { title: 'Assessment history' };
export default async function History({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const v = await loadTenant(params), q = await searchParams;
  if (!v.latest) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const x = await v.c.run(async (tx) => {
    const list = await history(tx), pick = (id: string | undefined, d: number) => list.find((a) => a.id === id) ?? list[Math.min(d, list.length - 1)]!;
    const to = pick(q.to, 0), from = pick(q.from, 1), [b, a] = [await assessment(tx, from.id), await assessment(tx, to.id)];
    return { list, from, to, changes: compareResults(await resultsOf(tx, b!), await resultsOf(tx, a!)) };
  });
  const opts = x.list.map((a) => <option key={a.id} value={a.id}>{when(a.assessedAt)} (score {a.scores.overall ?? 'n/a'})</option>);
  return (
    <>
      <PageHeader title="Assessment history" lead="How the tenant has changed, and what changed between two assessments." />
      <Panel title="Scores"><Trend points={[...x.list].reverse().map((h) => ({ date: h.assessedAt.toISOString(), security: h.scores.overall, copilot: h.scores.copilot, coverage: h.scores.coverage }))} /></Panel>
      <Panel className="mt-4" title="Before and after">
        <form className="flex flex-wrap items-end gap-3"><label className="min-w-56 flex-1 text-xs text-ink-2 sm:max-w-80">Before<select name="from" defaultValue={x.from.id} className={cn(fieldClass, 'mt-1')}>{opts}</select></label><label className="min-w-56 flex-1 text-xs text-ink-2 sm:max-w-80">After<select name="to" defaultValue={x.to.id} className={cn(fieldClass, 'mt-1')}>{opts}</select></label><button type="submit" className={buttonClass()}>Compare</button></form>
        <p className="mt-4 text-base font-medium">Security {x.from.scores.overall ?? 'n/a'} to {x.to.scores.overall ?? 'n/a'}. Copilot readiness {x.from.scores.copilot ?? 'n/a'} to {x.to.scores.copilot ?? 'n/a'}.</p>
        {x.changes.length ? <ul className="mt-2 divide-y">{x.changes.map((c) => <li key={c.controlId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"><span className="w-32 text-sm text-ink-2">{KIND[c.kind]}</span><Link href={`${v.base}/findings/${c.controlId}`} className="min-w-48 flex-1 font-medium hover:underline">{CONTROL_BY_ID.get(c.controlId)!.title} <Mono className="ml-1 text-ink-3">{c.controlId}</Mono></Link><span className="flex items-center gap-2">{c.before && <StatusPill status={c.before} />}<span className="text-ink-3">to</span><StatusPill status={c.after} /></span></li>)}</ul> : <p className="mt-2 text-sm text-ink-2">No control changed between these two.</p>}
      </Panel>
    </>
  );
}
