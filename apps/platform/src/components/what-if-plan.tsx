import { CONTROL_BY_ID, type Datasets, hasScript, planText, WHAT_IF_ORDER, WHAT_IFS, whatIfPlan, type WhatIfId } from '@lantern/core';
import { Button, buttonClass, cn, Notice, Panel, StatusPill } from '@lantern/ui';
import { TerminalSquare } from 'lucide-react';
import Link from 'next/link';
import type { WorkStatus } from '@/db/schema';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { PlanTasks } from './plan-tasks';

type Tones = React.ComponentProps<typeof DataTable>['columns'][number]['tones'];
const MAX_ROWS = 5000, SHOW = 10;
export interface PlanWork { edit: boolean; tenantId: string; people: { id: string; name: string }[]; items: { controlId: string; status: WorkStatus; assigneeId: string | null; dueDate: string | null }[]; settled: (controlId: string) => boolean }
export function WhatIfPlanView({ work, d, picked, can, now, settings, tenant, assessed, base, tones }: { work: PlanWork; d: Datasets; picked: WhatIfId[]; can: (id: WhatIfId) => boolean; now: Date; settings: Parameters<typeof whatIfPlan>[3]; tenant: string; assessed: Date; base: string; tones: Tones }) {
  const p = whatIfPlan(d, picked, now, settings), more = (p.score.after ?? 0) - (p.score.before ?? 0), fewer = p.risks.before - p.risks.after, busy = p.rows.filter((r) => r.tone !== 'muted').length;
  const todo = p.steps.flatMap((s, i) => { const w = work.items.find((x) => x.controlId === s.controlId); return s.skipped ? [] : [{ controlId: s.controlId, step: i + 1, title: s.title, status: w?.status ?? 'open' as const, assigneeId: w?.assigneeId ?? '', dueDate: w?.dueDate ?? '' }]; });
  const figure = (label: string, a: number | string, b: number | string, note: string, good: boolean) => <div className="p-4"><p className="text-sm text-ink-2">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{a} <span className="text-base font-normal text-ink-3">to</span> <span className={cn(good && 'text-good')}>{b}</span></p><p className="mt-0.5 text-sm text-ink-3">{note}</p></div>;
  return (
    <div className="space-y-4">
      <Panel title="Changes in the plan" note="In the order to do them." className="no-print"><form action={`${base}/what-if`}><input type="hidden" name="view" value="plan" /><input type="hidden" name="chosen" value="1" />
        <fieldset className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3"><legend className="sr-only">Changes in the plan</legend>{WHAT_IF_ORDER.map((id) => <label key={id} className={cn('flex items-start gap-2 text-sm', !can(id) && 'text-ink-3')}><input type="checkbox" name="pick" value={id} defaultChecked={picked.includes(id)} disabled={!can(id)} className="mt-0.5 size-4 accent-[var(--accent)]" /><span>{WHAT_IFS[id].title}{!can(id) ? <span className="block text-xs">Nothing to do, or not known</span> : work.settled(WHAT_IFS[id].controlId) && <span className="block text-xs text-ink-3">Accepted, or marked as not relevant</span>}</span></label>)}</fieldset>
        <Button type="submit" variant="primary" className="mt-4">Work out</Button></form></Panel>
      <div className="min-w-0 space-y-4">
        {!p.steps.length ? <Notice>Choose at least one change.</Notice> : <>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">{p.steps.length === 1 ? 'One change' : `${p.steps.length} changes, one after the other`}</h2><CodeActions code={planText(p, tenant, assessed)} filename="change-plan.txt" /></div>
          <div className="grid divide-y rounded-lg border bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {figure('Security score', p.score.before ?? 'n/a', p.score.after ?? 'n/a', more > 0 ? `${more} better` : more < 0 ? `${-more} lower` : 'No change in the score', more > 0)}
            {figure('Combined risks', p.risks.before, p.risks.after, fewer > 0 ? `${fewer} would be gone` : fewer < 0 ? `${-fewer} more` : 'None of them depends on this', fewer > 0)}
            <div className="p-4"><p className="text-sm text-ink-2">Need something from you or them</p><p className="mt-1 text-2xl font-semibold tabular-nums">{busy.toLocaleString('en-US')}</p><p className="mt-0.5 text-sm text-ink-3">of {p.rows.length.toLocaleString('en-US')} accounts and teams affected</p></div>
          </div>
          <Panel title="Steps" note="Cleaning up comes first, since an account that goes away does not have to register for MFA."><ol className="-my-3 divide-y">{p.steps.map((s, i) => { const up = (s.score.after ?? 0) - (s.score.before ?? 0), gone = s.risks.before - s.risks.after; return (
            <li key={s.id} className="flex break-inside-avoid gap-3 py-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted-soft text-xs font-medium">{i + 1}</span><div className="min-w-0 flex-1 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1"><Link href={`${base}/what-if?change=${s.id}`} className="font-medium hover:underline">{s.title}</Link>{!s.skipped && <span className={cn('tabular-nums', up > 0 ? 'font-medium text-good' : 'text-ink-3')}>{up > 0 ? `+${up} ${up === 1 ? 'point' : 'points'}` : up < 0 ? `${up} points` : 'No points'}{gone > 0 && `, ${gone} ${gone === 1 ? 'risk' : 'risks'} gone`}</span>}</div>
              {s.skipped ? <p className="text-ink-2">{s.skipped}</p> : <><p className="text-ink-2">{s.summary}</p><ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">{s.first.map((x) => <li key={x}>{x}</li>)}</ul>{s.left && <p className="mt-1.5 text-medium">Still open after this: {s.left}</p>}{hasScript(s.controlId) && <Link href={`${base}/scripts?control=${s.controlId}`} className={cn(buttonClass(), 'no-print mt-2')}><TerminalSquare />Script</Link>}</>}
            </div></li>); })}</ol></Panel>
          {work.edit && todo.length > 0 && <PlanTasks key={todo.map((t) => `${t.controlId}${t.assigneeId}${t.dueDate}`).join()} tenantId={work.tenantId} base={base} people={work.people} steps={todo} />}
          {p.rows.length > 0 && <DataTable key={picked.join()} name="change-plan" empty="Nothing matches these filters." columns={[{ key: 'name', label: 'Account or team' }, { key: 'effect', label: 'What happens', kind: 'pill', filter: true, tones }, { key: 'steps', label: 'Step' }, { key: 'detail', label: 'Why', wide: true }]}
            rows={p.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.start ?? r.id, href: r.start ? `${base}/graph?${new URLSearchParams({ view: 'access', from: r.start })}` : undefined, sub: r.email, cells: { name: r.name, effect: r.effects[0]!.effect, steps: r.effects.map((e) => e.step).sort().join(', '), detail: r.effects.length === 1 ? r.effects[0]!.detail : r.effects.map((e) => `Step ${e.step}: ${e.effect.replace(/\?$/, '')}. ${e.detail}`).join('. ') } }))} />}
          {p.rows.length > MAX_ROWS && <Notice>Showing the first {MAX_ROWS.toLocaleString('en-US')} of {p.rows.length.toLocaleString('en-US')}.</Notice>}
          {p.changes.length > 0 && <Panel title="Checks that would change"><ul className="-my-2 divide-y text-sm">{p.changes.slice(0, SHOW).map((c) => <li key={c.controlId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"><Link href={`${base}/findings/${c.controlId}`} className="min-w-48 flex-1 font-medium hover:underline">{CONTROL_BY_ID.get(c.controlId)!.title}</Link><span className="flex items-center gap-2">{c.before && <StatusPill status={c.before} />}<span className="text-ink-3">to</span><StatusPill status={c.after} /></span></li>)}{p.changes.length > SHOW && <li className="py-2 text-ink-3">And {p.changes.length - SHOW} more.</li>}</ul></Panel>}
          {p.blind.length > 0 && <Panel title="What Lantern cannot see"><ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">{p.blind.map((x) => <li key={x}>{x}</li>)}</ul></Panel>}
        </>}
        <Notice>Lantern makes the changes in a copy of the collected data and runs every check again after each step. Nothing is changed in your tenant.</Notice>
      </div>
    </div>
  );
}
