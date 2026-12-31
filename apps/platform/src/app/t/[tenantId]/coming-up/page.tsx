import { type ComingItem, type ComingKind, comingUp, toCalendar, whenDue } from '@lantern/core';
import { buttonClass, cn, Empty, Notice, PageHeader, Panel, Pill } from '@lantern/ui';
import { CalendarCheck } from 'lucide-react';
import Link from 'next/link';
import { SaveFile } from '@/components/code-actions';
import { PrintButton } from '@/components/print-button';
import { DataGaps } from '@/components/shared';
import { users } from '@/db/schema';
import { reviews, workItems } from '@/server/repo';
import { loadTenant, NoAssessment } from '@/server/view';

const PERIODS = [[30, 'Month'], [90, 'Quarter'], [365, 'Year']] as const, MAX = 200;
const GROUPS: [string, (d: number) => boolean][] = [['Already passed', (d) => d < 0], ['Next 7 days', (d) => d >= 0 && d <= 7], ['Within 30 days', (d) => d > 7 && d <= 30], ['Later', (d) => d > 30]];
const KIND: Record<ComingKind, string> = { Secret: 'secrets', Certificate: 'certificates', 'Accepted risk': 'accepted risks', Task: 'tasks', 'Access review': 'access reviews' };
export const metadata = { title: 'Coming up' };
export default async function ComingUpPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ days?: string }> }) {
  const v = await loadTenant(params), q = await searchParams, days = PERIODS.find(([d]) => String(d) === q.days)?.[0] ?? 90;
  if (!v.latest || !v.datasets) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const x = await v.c.run(async (tx) => ({ reviews: await reviews(tx), work: await workItems(tx), names: new Map((await tx.select({ id: users.id, name: users.name }).from(users)).map((u) => [u.id, u.name])) }));
  const now = new Date(), c = comingUp(v.datasets, x.work.map((w) => ({ controlId: w.controlId, status: w.status, assignee: w.assigneeId ? x.names.get(w.assigneeId) ?? null : null, dueDate: w.dueDate, acceptedUntil: w.acceptedUntil })), x.reviews, now, days, v.c.tenant.settings.reviewMonths), stops = c.items.filter((i) => i.breaks && i.days >= 0).length, late = c.items.filter((i) => i.days < 0).length;
  const row = (i: ComingItem) => <li key={i.id} className="grid break-inside-avoid gap-x-4 gap-y-0.5 px-4 py-3 text-sm sm:grid-cols-[9rem_minmax(0,1fr)_auto]"><div><time dateTime={i.date} className="font-medium">{new Date(i.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</time><span className={cn('block text-xs', i.days < 0 ? 'text-critical' : 'text-ink-3')}>{whenDue(i.days)}</span></div><div className="min-w-0"><Link href={`${v.base}${i.path}`} className="font-medium break-words hover:underline">{i.title}</Link><p className="text-ink-2">{i.detail}</p></div><div className="flex items-start gap-1.5">{i.breaks && <Pill tone="critical">{i.days < 0 ? 'Has run out' : 'No replacement'}</Pill>}<Pill>{i.kind}</Pill></div></li>;
  return (
    <>
      <PageHeader title="Coming up" lead="Everything with an end date, so that nothing runs out by surprise."><div className="no-print flex flex-wrap gap-2">{c.items.length > 0 && <><SaveFile content={toCalendar(c.items.filter((i) => i.days >= 0), v.c.tenant, now)} filename="coming-up.ics" type="text/calendar" label="Calendar file" /><PrintButton /></>}</div></PageHeader>
      <nav aria-label="Period" className="no-print mb-4 flex flex-wrap gap-1">{PERIODS.map(([d, l]) => <Link key={d} href={`${v.base}/coming-up?days=${d}`} aria-current={d === days ? 'true' : undefined} className={buttonClass(d === days ? 'secondary' : 'ghost')}>{l}</Link>)}</nav>
      <DataGaps a={v.latest.assessment} keys={['applications']} />
      {c.items.length > 0 && <p className="mb-4 text-ink-2">{Object.entries(KIND).map(([k, l]) => [c.items.filter((i) => i.kind === k).length, l] as const).filter(([n]) => n).map(([n, l]) => `${n} ${n === 1 ? l.slice(0, -1) : l}`).join(', ')}.{stops > 0 && <span className="font-medium text-critical"> {stops} {stops === 1 ? 'has' : 'have'} nothing to replace {stops === 1 ? 'it' : 'them'}.</span>}{late > 0 && ` ${late} already passed.`}</p>}
      {c.items.length ? <div className="space-y-4">{GROUPS.map(([title, is]) => { const list = c.items.filter((i) => is(i.days)); return list.length > 0 && <Panel key={title} title={title} action={<span className="text-sm text-ink-3">{list.length}</span>} bodyClass="p-0"><ul className="divide-y">{list.slice(0, MAX).map(row)}</ul>{list.length > MAX && <p className="border-t px-4 py-3 text-sm text-ink-3">And {list.length - MAX} more. Choose a shorter period.</p>}</Panel>; })}</div>
        : <Empty icon={CalendarCheck} title={c.gaps.length ? 'No dates in the data that could be read' : 'Nothing ends in this period'}>{c.gaps[0] ?? 'No secrets, certificates, accepted risks, tasks or reviews.'}</Empty>}
      <div className="mt-4"><Notice>Secrets and certificates are from the latest assessment, and only for applications registered in this tenant. Lantern sees when a credential runs out, not if it is in use.</Notice></div>
    </>
  );
}
