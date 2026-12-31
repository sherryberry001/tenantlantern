import { accessChanges, type BriefingItem, briefing, briefingBaseline, comingUp, reviewStatus, whatIfWorth, whenDue } from '@lantern/core';
import { buttonClass, cn, Notice, PageHeader, Panel, Pill, Severity } from '@lantern/ui';
import Link from 'next/link';
import { CodeActions } from '@/components/code-actions';
import { PrintButton } from '@/components/print-button';
import { day } from '@/components/shared';
import { users } from '@/db/schema';
import { changeKey, datasetsOf, history, openChanges, resultsOf, reviews, settledChanges, workItems } from '@/server/repo';
import { loadTenant, NoAssessment } from '@/server/view';

const PERIODS = [[7, 'Week'], [30, 'Month'], [90, 'Quarter']] as const, SHOW = 6;
const TONE = { good: 'text-good', medium: 'text-medium', critical: 'text-critical', muted: 'text-ink' } as const, EFFORT: Record<string, string> = { low: 'Little work', medium: 'Some work', high: 'A lot of work' };
const long = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const metadata = { title: 'Briefing' };
export default async function BriefingPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ days?: string }> }) {
  const v = await loadTenant(params), q = await searchParams, days = PERIODS.find(([d]) => String(d) === q.days)?.[0] ?? 7;
  if (!v.latest || !v.graph || !v.datasets) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const { assessment: a, results } = v.latest;
  const x = await v.c.run(async (tx) => {
    const list = await history(tx, 200), base = briefingBaseline(list, days), previous = list[1];
    return { base, before: base ? await resultsOf(tx, base) : [], previous, earlier: previous ? await datasetsOf(tx, previous.id) : null, settled: await settledChanges(tx, v.latest!.assessment.assessedAt), open: (await openChanges(tx, 1)).total, reviews: await reviews(tx), work: await workItems(tx), names: new Map((await tx.select({ id: users.id, name: users.name }).from(users)).map((u) => [u.id, u.name])) };
  });
  const point = (m: typeof a, r: typeof results) => ({ at: m.assessedAt.toISOString(), score: m.scores.overall, coverage: m.scores.coverage, results: r });
  const today = new Date(), checked = x.reviews.map((r) => ({ r, s: reviewStatus(v.datasets!, a.assessedAt, r, today.toISOString().slice(0, 10), v.c.tenant.settings.reviewMonths) }));
  const late = checked.filter((c) => c.s.state === 'late').map((c) => c.r.ownerName), again = checked.filter((c) => c.s.state === 'again').map((c) => c.r.ownerName), kept = checked.flatMap((c) => c.s.left), stops = comingUp(v.datasets, [], [], today, 30).items.filter((i) => i.breaks).map((i) => ({ name: i.title, when: i.days < 0 ? `ran out ${long(new Date(i.date))}` : `runs out ${long(new Date(i.date))}, ${whenDue(i.days).toLowerCase()}` }));
  // What someone has said was meant is not brought up again.
  const all = x.previous && x.earlier ? accessChanges(x.earlier, v.datasets) : null, latestChanges = all && { ...all, changes: all.changes.filter((c) => !x.settled.has(changeKey(c))) };
  const b = briefing({
    tenant: v.c.tenant.name, today: day(new Date())!, now: point(a, results), before: x.base ? point(x.base, x.before) : null, chains: v.graph.chains,
    work: x.work.map((w) => ({ controlId: w.controlId, status: w.status, assignee: w.assigneeId ? x.names.get(w.assigneeId) ?? null : null, dueDate: w.dueDate, acceptedUntil: w.acceptedUntil })),
    access: x.previous && x.earlier ? { since: x.previous.assessedAt.toISOString(), ...latestChanges! } : null,
    reviews: { late, kept }, stops,
    worth: whatIfWorth(v.datasets, v.now, v.settings).each,
  });
  const finding = (id: string) => `${v.base}/findings/${id}`, apart = x.base ? Math.round((a.assessedAt.getTime() - x.base.assessedAt.getTime()) / 86_400_000) : 0;
  const list = (items: BriefingItem[], levels = true) => <ul className="-my-2 divide-y text-sm">{items.slice(0, SHOW).map((i) => <li key={i.controlId} className="py-2"><span className="flex items-start justify-between gap-3"><Link href={finding(i.controlId)} className="font-medium hover:underline">{i.title}</Link>{levels && <Severity level={i.severity} />}</span>{i.note && <span className="block text-ink-2">{i.note}</span>}</li>)}{items.length > SHOW && <li className="py-2 text-ink-3">And {items.length - SHOW} more.</li>}</ul>;
  const left = [
    b.worse.length > 0 && <Panel key="worse" title="No longer in place">{list(b.worse)}</Panel>,
    b.access.length > 0 && x.previous && <Panel key="access" title="Changes to check" note={`Since ${long(x.previous.assessedAt)}. Did someone mean to do this?`} action={<Link href={`${v.base}/graph?view=changes`} className="no-print text-sm text-accent hover:underline">Answer</Link>}><ul className="-my-2 divide-y text-sm">{b.access.slice(0, SHOW).map((c) => <li key={c.id} className="py-2">{c.page || c.start ? <Link href={c.page ? `${v.base}/${c.page}` : `${v.base}/graph?${new URLSearchParams({ view: 'access', from: c.start! })}`} className="font-medium hover:underline">{c.what}: {c.who}</Link> : <span className="font-medium">{c.what}: {c.who}</span>}<span className="block text-ink-2">{c.detail}</span>{c.by && <span className="block text-ink-3">Changed by {c.by.who}</span>}</li>)}{b.access.length > SHOW && <li className="py-2 text-ink-3">And {b.access.length - SHOW} more.</li>}</ul>{x.open > b.access.length && <p className="mt-3 border-t pt-2 text-sm text-ink-3">{x.open - b.access.length} from earlier assessments {x.open - b.access.length === 1 ? 'has' : 'have'} no final answer yet.</p>}</Panel>,
    kept.length + late.length + again.length > 0 && <Panel key="reviews" title="Access reviews" action={<Link href={`${v.base}/graph?view=reviews`} className="no-print text-sm text-accent hover:underline">All reviews</Link>}>{kept.length > 0 && <><p className="text-sm font-medium">Still there after the owner said no</p><ul className="text-sm text-ink-2">{kept.slice(0, SHOW).map((k) => <li key={k.key}>{k.person} in {k.space}</li>)}{kept.length > SHOW && <li>And {kept.length - SHOW} more.</li>}</ul></>}{late.length > 0 && <div className={cn(kept.length > 0 && 'mt-3')}><p className="text-sm font-medium">Late with an answer</p><p className="text-sm text-ink-2">{late.slice(0, SHOW).join(', ')}{late.length > SHOW && ` and ${late.length - SHOW} more`}</p></div>}{again.length > 0 && <div className={cn(kept.length + late.length > 0 && 'mt-3')}><p className="text-sm font-medium">Time to ask again</p><p className="text-sm text-ink-2">{again.slice(0, SHOW).join(', ')}{again.length > SHOW && ` and ${again.length - SHOW} more`}</p></div>}</Panel>,
    b.found.length > 0 && <Panel key="found" title="Found now" note="Could not be checked before, so it may be old.">{list(b.found)}</Panel>,
  ].filter(Boolean), right = [
    b.better.length > 0 && <Panel key="better" title="Now in place">{list(b.better, false)}</Panel>,
    stops.length > 0 && <Panel key="stops" title="Integrations that can stop soon" note="The secret or certificate runs out, and there is no newer one." action={<Link href={`${v.base}/coming-up`} className="no-print text-sm text-accent hover:underline">Coming up</Link>}><ul className="-my-2 divide-y text-sm">{stops.slice(0, SHOW).map((s, k) => <li key={k} className="py-2"><span className="font-medium">{s.name}</span><span className="block text-ink-2">{s.when.charAt(0).toUpperCase() + s.when.slice(1)}</span></li>)}{stops.length > SHOW && <li className="py-2 text-ink-3">And {stops.length - SHOW} more.</li>}</ul></Panel>,
    b.lost.length > 0 && <Panel key="lost" title="Could not be checked this time">{list(b.lost)}</Panel>,
  ].filter(Boolean);
  return (
    <>
      <PageHeader title="Briefing" lead={`${v.c.tenant.name}, ${long(a.assessedAt)}. What changed, and what to do next.`}><div className="no-print flex flex-wrap gap-2"><PrintButton /><CodeActions code={b.text} filename="briefing.txt" /></div></PageHeader>
      <nav aria-label="Period" className="no-print mb-4 flex flex-wrap gap-1">{PERIODS.map(([d, l]) => <Link key={d} href={`${v.base}/briefing?days=${d}`} aria-current={d === days ? 'true' : undefined} className={buttonClass(d === days ? 'secondary' : 'ghost')}>{l}</Link>)}</nav>
      <section className="mb-4 rounded-lg border bg-surface p-5">
        <h2 className={cn('text-xl font-semibold', TONE[b.tone])}>{b.headline}</h2>
        <p className="mt-1.5 text-ink-2">Security score {a.scores.overall ?? 'not available'}{a.scores.overall !== null && ' of 100'}{x.base && x.base.scores.overall !== null && `, was ${x.base.scores.overall}`}. {b.open} open {b.open === 1 ? 'finding' : 'findings'}{b.accepted > 0 && `, and ${b.accepted} that you have accepted or marked as not relevant`}.{b.overdue > 0 && <span className="font-medium text-critical"> {b.overdue} {b.overdue === 1 ? 'task is' : 'tasks are'} late.</span>}</p>
        {x.base && Math.abs(apart - days) > 2 && <p className="mt-1 text-sm text-ink-3">There is no stored assessment from {days} days before, so this compares with one from {apart === 0 ? 'the same day' : `${apart} ${apart === 1 ? 'day' : 'days'} before`}.</p>}
      </section>
      <Panel title="Do this next" note="The most serious open findings that nobody has accepted." className="mb-4">
        {b.next.length ? <ol className="-my-3 divide-y">{b.next.map((i, k) => <li key={i.controlId} className="flex break-inside-avoid gap-3 py-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted-soft text-xs font-medium">{k + 1}</span><div className="min-w-0"><Link href={finding(i.controlId)} className="font-medium hover:underline">{i.title}</Link><p className="mt-0.5 text-sm text-ink-2"><span className="text-ink">{i.note}</span> {i.why}</p><p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm"><Severity level={i.severity} /><Pill>{EFFORT[i.effort]}</Pill><Pill tone={i.overdue ? 'critical' : 'muted'}>{i.progress}</Pill></p></div></li>)}</ol> : <p className="text-sm text-ink-2">Nothing is open in the data that could be read.</p>}
      </Panel>
      {b.gain && <section className="mb-4 flex break-inside-avoid flex-wrap items-center justify-between gap-3 rounded-lg border bg-surface px-5 py-4"><div className="min-w-0"><h2 className="font-semibold">Try first in What if: {b.gain.title}</h2><p className="mt-0.5 text-sm text-ink-2">{b.gain.text} That is the most of the changes there. See who it affects before you do it.</p></div><Link href={`${v.base}/what-if?change=${b.gain.id}`} className={cn(buttonClass('secondary'), 'no-print')}>Who is affected</Link></section>}
      {(left.length > 0 || right.length > 0) && <div className={cn('grid grid-cols-1 items-start gap-4', left.length > 0 && right.length > 0 && 'lg:grid-cols-2')}>{[left, right].map((side, k) => side.length > 0 && <div key={k} className="min-w-0 space-y-4">{side}</div>)}</div>}
      {b.caveats.length > 0 && <div className="mt-4"><Notice title="Good to know">{b.caveats.map((c) => <span key={c} className="block">{c}</span>)}</Notice></div>}
    </>
  );
}
