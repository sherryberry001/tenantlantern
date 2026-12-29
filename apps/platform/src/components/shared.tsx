import { CONTROL_BY_ID, DATASETS, type ControlResult, type DatasetKey, type Score } from '@lantern/core';
import { cn, Mono, Notice, Severity, StatusPill } from '@lantern/ui';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { AssessmentMeta } from '@/server/repo';

export const when = (d: Date | string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
export const day = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export function ago(d: Date | string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(d).getTime()) / 60_000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
/** Says plainly when the data behind a page is missing or incomplete. */
export function DataGaps({ a, keys }: { a: AssessmentMeta; keys: DatasetKey[] }) {
  const gaps = keys.filter((k) => a.datasetStatus[k]?.status !== 'ok');
  if (!gaps.length) return null;
  const by = (...status: string[]) => gaps.filter((k) => status.includes(a.datasetStatus[k]?.status ?? 'not_collected')), names = (ks: DatasetKey[]) => ks.map((k) => DATASETS[k].label).join(', ');
  const refused = by('forbidden'), off = by('not_collected');
  return <div className="mb-4"><Notice tone="medium" title="Some data is missing">
    {refused.length > 0 && <span className="block">Microsoft refused access to: {names(refused)}. Check the permissions of the collector and the consent, then run a new assessment.</span>}
    {by('partial', 'unlicensed', 'error').map((k) => <span key={k} className="block">{DATASETS[k].label}: {a.datasetStatus[k]!.status}{a.datasetStatus[k]!.detail ? `. ${a.datasetStatus[k]!.detail}` : ''}.</span>)}
    {off.length > 0 && <span className="block">Turned off in tenant settings: {names(off)}.</span>}
  </Notice></div>;
}
export function FindingList({ results, base, limit }: { results: ControlResult[]; base: string; limit?: number }) {
  if (!results.length) return <p className="py-6 text-center text-sm text-ink-3">Nothing needs attention here.</p>;
  return <ul className="-my-1 divide-y">{results.slice(0, limit).map((r) => { const c = CONTROL_BY_ID.get(r.controlId)!; return (
    <li key={r.controlId}><Link href={`${base}/findings/${r.controlId}`} className="group -mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-hover"><Severity level={c.severity} className="hidden w-20 sm:inline-flex" /><span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><span className="font-medium">{c.title}</span><Mono className="shrink-0 text-ink-3">{c.id}</Mono></span><span className="block text-sm text-ink-2">{r.summary}</span></span><StatusPill status={r.status} /><ChevronRight className="hidden size-4 text-ink-3 sm:block" /></Link></li>); })}</ul>;
}
export function ScoreDetails({ s }: { s: Score }) {
  return <details className="text-sm"><summary className="text-ink-2 hover:text-ink">How this is calculated</summary><div className="mt-2 space-y-2 text-ink-2"><p>{s.earned} of {s.possible} points earned, which gives {s.value ?? 'no score'}. A further {s.unassessed} points could not be assessed, so coverage is {s.coverage}%.</p><p>Critical controls weigh 10, high 6, medium 3 and low 1. A pass earns full weight, a warning half and a fail nothing. Controls that do not apply are left out.</p></div></details>;
}
export function Tabs({ items, current, base }: { items: { key: string; label: string; count?: number }[]; current: string; base: string }) {
  return <nav aria-label="Views" className="no-print mb-4 flex gap-1 overflow-x-auto border-b">{items.map((i) => <Link key={i.key} href={`${base}?view=${i.key}`} aria-current={i.key === current ? 'page' : undefined} className={cn('-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm', i.key === current ? 'border-accent font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>{i.label}{i.count !== undefined && <span className="text-xs text-ink-3 tabular-nums">{i.count}</span>}</Link>)}</nav>;
}
