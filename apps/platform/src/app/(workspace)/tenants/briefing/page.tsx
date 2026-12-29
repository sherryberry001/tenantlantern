import { fleetBriefing } from '@lantern/core';
import { buttonClass, cn, Empty, Notice, PageHeader, Panel, Severity } from '@lantern/ui';
import { Building2 } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from '@/components/code-actions';
import { PrintButton } from '@/components/print-button';
import { fleet } from '@/server/fleet';
import { requireViewer } from '@/server/session';

const PERIODS = [[7, 'Week'], [30, 'Month'], [90, 'Quarter']] as const, TONE = { critical: 'bg-critical', medium: 'bg-medium', muted: 'bg-ink-3' } as const, SHOW = 4;
const long = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const metadata = { title: 'Briefing for all tenants' };
export default async function FleetBriefingPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const v = await requireViewer(), q = await searchParams, days = PERIODS.find(([d]) => String(d) === q.days)?.[0] ?? 7, now = new Date(), b = fleetBriefing((await fleet(v, now, days)).map((r) => r.f), now);
  if (!b.lines.length) return <><PageHeader title="Briefing for all tenants" /><Panel><Empty icon={Building2} title="No tenants yet">There is nothing to brief about until a tenant is connected.</Empty></Panel></>;
  return (
    <>
      <PageHeader title="Briefing for all tenants" lead={`${long(now)}. Where to go first, what got better and what the tenants share.`}><div className="no-print flex flex-wrap gap-2"><PrintButton /><CodeActions code={b.text} filename="briefing-all-tenants.txt" /></div></PageHeader>
      <nav aria-label="Period" className="no-print mb-4 flex flex-wrap gap-1">{PERIODS.map(([d, l]) => <Link key={d} href={`/tenants/briefing?days=${d}`} aria-current={d === days ? 'true' : undefined} className={buttonClass(d === days ? 'secondary' : 'ghost')}>{l}</Link>)}</nav>
      <h2 className="mb-4 text-xl font-semibold">{b.headline}</h2>
      <ol className="space-y-4">{b.lines.map((l) => { const change = l.score !== null && l.was !== null ? l.score - l.was : null; return (
        <li key={l.id} className="grid break-inside-avoid gap-x-6 gap-y-3 rounded-lg border bg-surface p-5 sm:grid-cols-[13rem_1fr]">
          <div><h3 className="font-semibold"><Link href={`/t/${l.id}/briefing?days=${days}`} className="hover:underline">{l.name}</Link></h3>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{l.score ?? 'No score'}{l.score !== null && <span className="text-sm font-normal text-ink-3"> of 100</span>}</p>
            {change !== null && <p className={cn('text-sm', change > 0 ? 'text-good' : change < 0 ? 'text-critical' : 'text-ink-3')}>{change === 0 ? 'Same as' : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} since`} {long(l.since!)}</p>}
            {l.uneven && <p className="text-sm text-ink-3">Not the same checks could be read then.</p>}
            {l.assessedAt && <p className="text-sm text-ink-3">Assessed {long(l.assessedAt)}</p>}</div>
          <div className="min-w-0 space-y-3 text-sm">
            {l.why.length ? <ul className="space-y-1">{l.why.slice(0, SHOW).map((r) => <li key={r.text} className="flex gap-2"><span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', TONE[r.tone])} /><Link href={`/t/${l.id}${r.path}`} className="min-w-0 hover:underline">{r.text}</Link></li>)}{l.why.length > SHOW && <li className="pl-4 text-ink-3">And {l.why.length - SHOW} more.</li>}</ul> : <p className="text-ink-2">Nothing stands out in what could be read.</p>}
            {l.better.length > 0 && <div><p className="font-medium text-good">Now in place</p><ul className="text-ink-2">{l.better.slice(0, SHOW).map((x) => <li key={x}>{x}</li>)}{l.better.length > SHOW && <li>And {l.better.length - SHOW} more.</li>}</ul></div>}
            {l.next && <div><p className="font-medium">Do this next</p><p><Link href={`/t/${l.id}/findings/${l.next.controlId}`} className="text-ink-2 underline underline-offset-2">{l.next.title}</Link></p></div>}
          </div>
        </li>); })}</ol>
      {b.shared.length > 0 && <Panel title="Same problem in several tenants" note="Work out the fix once, then use it in each of them." className="mt-4"><ul className="-my-2 divide-y text-sm">{b.shared.slice(0, 5).map((p) => <li key={p.controlId} className="flex break-inside-avoid items-start justify-between gap-3 py-2"><div className="min-w-0"><Link href={`/controls/${p.controlId}`} className="font-medium hover:underline">{p.fix}</Link><p className="text-ink-2">{p.tenants.map((t) => t.name).join(', ')}</p></div><Severity level={p.severity} /></li>)}{b.shared.length > 5 && <li className="py-2"><Link href="/tenants#shared" className="text-accent underline underline-offset-2">All {b.shared.length} shared problems</Link></li>}</ul></Panel>}
      {b.unseen.length > 0 && <div className="mt-4"><Notice title="Good to know">Applications could not be read in {b.unseen.join(', ')}, so a credential can run out there without being listed.</Notice></div>}
    </>
  );
}
