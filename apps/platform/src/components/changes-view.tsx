import { accessChanges, type Datasets } from '@lantern/core';
import { buttonClass, Empty, Notice, Panel } from '@lantern/ui';
import { History } from 'lucide-react';
import Link from 'next/link';
import type { ChangeLogRow, OpenChanges } from '@/server/repo';
import { ChangeCheck, type OpenChange } from './change-check';
import { ANSWER } from './change-labels';
import { DataTable } from './data-table';
import { when } from './shared';

const MAX_ROWS = 5000, SHOW = 10;
const minute = (d: Date | string) => new Date(d).toISOString().slice(0, 16).replace('T', ' ');
const item = (r: ChangeLogRow): OpenChange => ({ id: r.id, priority: r.priority, what: r.what, who: r.who, detail: r.detail, by: r.byName, found: when(r.seenAt), answer: r.answer, answered: r.answeredBy && r.answeredAt ? `${r.answeredBy}, ${when(r.answeredAt)}` : null, note: r.note });

function ToCheck({ tenantId, open, canEdit }: { tenantId: string; open: OpenChanges; canEdit: boolean }) {
  if (!open.total && !open.lately.length) return null;
  return <Panel title={open.total ? `Did someone mean to do this? ${open.total} to answer` : 'All important changes have an answer'} note="Changes with high priority, from every assessment that is saved here.">
    {open.rows.length > 0 && <ul className="-my-3 divide-y">{open.rows.slice(0, SHOW).map((r) => <ChangeCheck key={`${r.id}-${r.answer}`} tenantId={tenantId} change={item(r)} canEdit={canEdit} />)}{open.total > SHOW && <li className="py-3 text-sm text-ink-3">And {(open.total - SHOW).toLocaleString('en-US')} more. They come up when you have answered these.</li>}</ul>}
    {open.lately.length > 0 && <details className={open.rows.length ? 'mt-4 border-t pt-3' : ''}><summary className="cursor-pointer text-sm text-ink-2">Latest answers</summary><ul className="divide-y">{open.lately.map((r) => <ChangeCheck key={`${r.id}-${r.answer}`} tenantId={tenantId} change={item(r)} canEdit={canEdit} />)}</ul></details>}
  </Panel>;
}

export function ChangesView({ before, after, base, tenantId, canEdit, open, log }: { before: { at: Date; datasets: Datasets | null } | null; after: { at: Date; datasets: Datasets }; base: string; tenantId: string; canEdit: boolean; open: OpenChanges; /** Set when the saved changes are asked for. */ log: ChangeLogRow[] | null }) {
  const url = `${base}/graph?view=changes`;
  return <div className="space-y-4">
    <ToCheck tenantId={tenantId} open={open} canEdit={canEdit} />
    <nav aria-label="Which changes" className="flex flex-wrap gap-1"><Link href={url} aria-current={log ? undefined : 'true'} className={buttonClass(log ? 'ghost' : 'secondary')}>Since the assessment before</Link><Link href={`${url}&all=1`} aria-current={log ? 'true' : undefined} className={buttonClass(log ? 'secondary' : 'ghost')}>All saved changes</Link></nav>
    {log ? <Saved log={log} /> : <Latest before={before} after={after} base={base} />}
  </div>;
}
function Saved({ log }: { log: ChangeLogRow[] }) {
  if (!log.length) return <Empty icon={History} title="No changes are saved yet">Lantern saves what each new assessment finds, from version 0.43. Changes before that are not here.</Empty>;
  return <>
    <DataTable name="saved-changes" columns={[{ key: 'who', label: 'Who or what' }, { key: 'what', label: 'Change', filter: true }, { key: 'detail', label: 'Details', wide: true }, { key: 'by', label: 'Changed by' }, { key: 'when', label: 'When (UTC)', kind: 'date' }, { key: 'found', label: 'Found', kind: 'date' }, { key: 'priority', label: 'Priority', kind: 'severity', filter: true }, { key: 'answer', label: 'Answer', filter: true }, { key: 'note', label: 'Answered by' }]}
      rows={log.map((r) => ({ id: String(r.id), cells: { who: r.who, what: r.what, detail: r.detail, by: r.byName ?? (r.logRead ? 'Not in the log' : 'Not known'), when: r.byAt ? minute(r.byAt) : 'Not known', found: minute(r.seenAt).slice(0, 10), priority: r.priority, answer: r.answer ? ANSWER[r.answer] : ['critical', 'high'].includes(r.priority) ? 'Not answered' : 'Not asked', note: r.answeredBy ? `${r.answeredBy}${r.note ? `: ${r.note}` : ''}` : '' } }))} />
    <Notice>A change is found when two assessments in a row differ. Something that was changed and changed back in between is not here. Changes are kept for a year, or for the retention time you have set.{log.length === MAX_ROWS && ` The latest ${MAX_ROWS.toLocaleString('en-US')} are shown.`}</Notice>
  </>;
}
function Latest({ before, after, base }: { before: { at: Date; datasets: Datasets | null } | null; after: { at: Date; datasets: Datasets }; base: string }) {
  if (!before?.datasets) return <Empty icon={History} title="Nothing to compare with yet">Run a second assessment. Lantern then shows what changed in access, settings and email domains in between.</Empty>;
  const { changes, gaps, log } = accessChanges(before.datasets, after.datasets), high = changes.filter((c) => c.priority === 'high').length;
  return <>
    <p className="text-ink-2">Between {when(before.at)} and {when(after.at)}: <span className="font-medium text-ink">{changes.length.toLocaleString('en-US')} {changes.length === 1 ? 'change' : 'changes'}</span>{high > 0 && `, ${high} to look at first`}.</p>
    {gaps.length > 0 && <Notice tone="medium" title="This comparison is not complete">{gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    {changes.length ? <DataTable name="access-changes" columns={[{ key: 'who', label: 'Who or what' }, { key: 'what', label: 'Change', filter: true }, { key: 'detail', label: 'Details', wide: true }, ...(log.read ? [{ key: 'by', label: 'Changed by' }, { key: 'when', label: 'When (UTC)', kind: 'date' as const }] : []), { key: 'priority', label: 'Priority', kind: 'severity', filter: true }]}
      rows={changes.slice(0, MAX_ROWS).map((c) => ({ id: c.id, href: c.page ? `${base}/${c.page}` : c.start ? `${base}/graph?${new URLSearchParams({ view: 'access', from: c.start })}` : undefined, cells: { priority: c.priority, what: c.what, who: c.who, detail: c.detail, ...(log.read ? { by: c.by?.who ?? 'Not in the log', when: c.by ? new Date(c.by.at).toISOString().slice(0, 16).replace('T', ' ') : 'Not known' } : {}) } }))} /> : <p className="rounded-lg border bg-surface p-4 text-sm text-ink-2">{gaps.length ? 'No change was found in the data that could be compared.' : 'No change in roles, teams, applications, policies, accounts, settings or email domains.'}</p>}
    <Notice>A change is not a problem by itself. High priority means it can give wide access or weaken protection, so check that someone meant to do it. {log.read ? <>Names come from the audit log in Entra ID. If several people did the same kind of change to the same thing, all are named, latest first. An app can have acted for a person. Changes in SharePoint settings and DNS are not in that log.{log.note && ` ${log.note}`}</> : 'The audit log in Entra ID was not read in the latest assessment, so Lantern cannot say who made the change.'}</Notice>
  </>;
}
