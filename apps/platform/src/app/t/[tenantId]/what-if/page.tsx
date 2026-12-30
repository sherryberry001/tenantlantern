import { CONTROL_BY_ID, hasScript, isSettled, WHAT_IFS, whatIf, type WhatIfId, whatIfWorth } from '@lantern/core';
import { buttonClass, cn, Notice, PageHeader, Panel, StatusPill } from '@lantern/ui';
import { TerminalSquare } from 'lucide-react';
import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { DataTable } from '@/components/data-table';
import { DataGaps } from '@/components/shared';
import { WhatIfPlanView } from '@/components/what-if-plan';
import { tenantAccess, users } from '@/db/schema';
import { workItems } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { loadTenant, NoAssessment } from '@/server/view';

const MAX_ROWS = 5000, SHOW = 10, IDS = Object.keys(WHAT_IFS) as WhatIfId[];
const TONES = { 'Must be excluded': 'critical', 'Runs the sync': 'critical', 'Emergency account?': 'critical', 'Team loses its owner': 'critical', 'Nobody can let people in': 'critical', 'Has to register': 'medium', 'Check first': 'medium', 'Not known': 'medium', 'Loses admin role': 'medium', 'Closes for others': 'medium', 'Keeps working': 'good' } as const;
export const metadata = { title: 'What if' };
export default async function WhatIfPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ change?: string; view?: string; chosen?: string; pick?: string | string[] }> }) {
  const v = await loadTenant(params), q = await searchParams;
  if (!v.latest || !v.datasets) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const status = new Map(v.latest.results.map((r) => [r.controlId, r.status])), open = (id: WhatIfId) => ['FAIL', 'WARNING'].includes(status.get(WHAT_IFS[id].controlId) ?? '');
  const head = (plan: boolean) => <><PageHeader title="What if" lead="Choose a change. See who it affects and what it is worth, before anyone makes it." />
    <nav aria-label="View" className="no-print mb-4 flex flex-wrap gap-1">{([['One change', '', !plan], ['Several together', '?view=plan', plan]] as const).map(([l, h, on]) => <Link key={l} href={`${v.base}/what-if${h}`} aria-current={on ? 'true' : undefined} className={buttonClass(on ? 'secondary' : 'ghost')}>{l}</Link>)}</nav>
    <DataGaps a={v.latest!.assessment} keys={['users', 'mfaRegistration', 'roleAssignments', 'caPolicies', 'groups']} /></>;
  if (q.view === 'plan') {
    const x = await v.c.run(async (tx) => ({ items: await workItems(tx), people: await tx.select({ id: users.id, name: users.name }).from(users).innerJoin(tenantAccess, and(eq(tenantAccess.userId, users.id), eq(tenantAccess.tenantId, v.c.tenant.id))).orderBy(users.name) })), today = new Date().toISOString().slice(0, 10);
    // Without a choice, everything that is open and that nobody has accepted is in the plan.
    const settled = (id: string) => isSettled(x.items.find((w) => w.controlId === id), today), asked = [q.pick ?? []].flat(), picked = IDS.filter((id) => open(id) && (q.chosen ? asked.includes(id) : !settled(WHAT_IFS[id].controlId)));
    const work = { edit: atLeast(v.c.viewer.role, 'analyst'), tenantId: v.c.tenant.id, people: x.people, items: x.items.map((w) => ({ controlId: w.controlId, status: w.status, assigneeId: w.assigneeId, dueDate: w.dueDate })), settled };
    return <>{head(true)}<WhatIfPlanView work={work} d={v.datasets} picked={picked} can={open} now={v.now} settings={v.settings} tenant={v.c.tenant.name} assessed={v.latest.assessment.assessedAt} base={v.base} tones={TONES} /></>;
  }
  const worth = whatIfWorth(v.datasets, v.now, v.settings), value = (x: WhatIfId) => (worth.each[x]?.points ?? -1000) * 100 + (worth.each[x]?.risks ?? 0), sorted = [...IDS].sort((a, b) => value(b) - value(a)), all = worth.together;
  const gain = (x: WhatIfId) => { const e = worth.each[x]; return !e ? null : e.points > 0 ? `+${e.points}` : e.points < 0 ? String(e.points) : e.risks > 0 ? `${e.risks} ${e.risks === 1 ? 'risk' : 'risks'}` : 'No points'; };
  const id = IDS.find((x) => x === q.change) ?? sorted[0]!, w = whatIf(v.datasets, id, v.now, v.settings), more = (w.score.after ?? 0) - (w.score.before ?? 0), fewer = w.risks.before - w.risks.after;
  const steps = (xs: string[]) => <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">{xs.map((x) => <li key={x}>{x}</li>)}</ul>, figure = (label: string, a: number | string, b: number | string, note: string, good: boolean) => <div className="p-4"><p className="text-sm text-ink-2">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{a} <span className="text-base font-normal text-ink-3">to</span> <span className={cn(good && 'text-good')}>{b}</span></p><p className="mt-0.5 text-sm text-ink-3">{note}</p></div>;
  return (
    <>
      {head(false)}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[19rem_minmax(0,1fr)]">
        <Panel title="Change" note="The one worth most comes first." bodyClass="p-2" className="self-start"><ul>{sorted.map((x) => <li key={x}><Link href={`${v.base}/what-if?change=${x}`} aria-current={x === id ? 'true' : undefined} className={cn('flex items-center justify-between gap-3 rounded-md px-2.5 py-2 text-sm hover:bg-hover', x === id && 'bg-accent-soft font-medium')}><span>{WHAT_IFS[x].title}</span><span className={cn('shrink-0 text-xs font-normal tabular-nums', (worth.each[x]?.points ?? 0) > 0 ? 'font-medium text-good' : 'text-ink-3')}>{gain(x) ?? (!open(x) && ['PASS', 'NOT_APPLICABLE'].includes(status.get(WHAT_IFS[x].controlId) ?? '') ? 'Nothing to do' : 'Not known')}</span></Link></li>)}</ul>
          {all.changes > 1 && <p className="mx-2.5 mt-2 border-t pt-3 pb-1.5 text-sm text-ink-2">All {all.changes} together: score <span className="font-medium text-ink">{all.score.before ?? 'n/a'} to {all.score.after ?? 'n/a'}</span>, combined risks <span className="font-medium text-ink">{all.risks.before} to {all.risks.after}</span>. <Link href={`${v.base}/what-if?${new URLSearchParams([['view', 'plan'], ['chosen', '1'], ...Object.keys(worth.each).map((k) => ['pick', k])])}`} className="text-accent underline underline-offset-2">See the plan</Link></p>}</Panel>
        <div className="min-w-0 space-y-4">
          <h2 className="text-xl font-semibold">{w.title}</h2>
          {w.nothing ? <Notice>{w.nothing}</Notice> : <>
            <p className="text-ink-2">{w.summary}</p>
            <div className="grid divide-y rounded-lg border bg-surface sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              {figure('Security score', w.score.before ?? 'n/a', w.score.after ?? 'n/a', more > 0 ? `${more} better` : more < 0 ? `${-more} lower` : 'No change in the score', more > 0)}
              {figure('Combined risks', w.risks.before, w.risks.after, fewer > 0 ? `${fewer} would be gone` : fewer < 0 ? `${-fewer} more` : 'None of them depends on this', fewer > 0)}
            </div>
            {w.left && <Notice tone="medium" title="Still open after this">{w.left}</Notice>}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel title="Do this first" action={hasScript(w.controlId) && <Link href={`${v.base}/scripts?control=${w.controlId}`} className={buttonClass()}><TerminalSquare />Script</Link>}>{steps(w.first)}</Panel>
              <Panel title="What Lantern cannot see">{steps(w.blind)}</Panel>
            </div>
            <DataTable key={id} name={`what-if-${id}`} empty={w.rows.length ? 'Nothing matches these filters.' : 'Nobody is affected in the collected data.'} columns={[{ key: 'name', label: id === 'private-groups' ? 'Team or group' : 'Account' }, { key: 'effect', label: 'What happens', kind: 'pill', filter: true, tones: TONES }, { key: 'detail', label: 'Why', wide: true }]}
              rows={w.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: r.start ? `${v.base}/graph?${new URLSearchParams({ view: 'access', from: r.start })}` : undefined, sub: r.email, cells: { name: r.name, effect: r.effect, detail: r.detail } }))} />
            {w.rows.length > MAX_ROWS && <Notice>Showing the first {MAX_ROWS.toLocaleString('en-US')} of {w.rows.length.toLocaleString('en-US')}.</Notice>}
            {w.changes.length > 0 && <Panel title="Checks that would change"><ul className="-my-2 divide-y text-sm">{w.changes.slice(0, SHOW).map((c) => <li key={c.controlId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"><Link href={`${v.base}/findings/${c.controlId}`} className="min-w-48 flex-1 font-medium hover:underline">{CONTROL_BY_ID.get(c.controlId)!.title}</Link><span className="flex items-center gap-2">{c.before && <StatusPill status={c.before} />}<span className="text-ink-3">to</span><StatusPill status={c.after} /></span></li>)}{w.changes.length > SHOW && <li className="py-2 text-ink-3">And {w.changes.length - SHOW} more.</li>}</ul></Panel>}
          </>}
          <Notice>Lantern makes the change in a copy of the collected data and runs every check again. Nothing is changed in your tenant.</Notice>
        </div>
      </div>
    </>
  );
}
