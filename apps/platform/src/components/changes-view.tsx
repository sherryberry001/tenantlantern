import { accessChanges, changeQuestions, type Datasets, type Lang, stillThere, undoPlan } from '@lantern/core';
import { buttonClass, Empty, Notice, Panel, Pill } from '@lantern/ui';
import { History } from 'lucide-react';
import Link from 'next/link';
import type { ChangeLogRow, OpenChanges } from '@/server/repo';
import { ChangeAsked } from './change-asked';
import { ChangeCheck, type OpenChange } from './change-check';
import { ANSWER } from './change-labels';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { MessageLanguage } from './message-language';
import { when } from './shared';

const MAX_ROWS = 5000, SHOW = 10;
const minute = (d: Date | string) => new Date(d).toISOString().slice(0, 16).replace('T', ' ');
const item = (r: ChangeLogRow, d: Datasets): OpenChange => ({ undo: r.undo ? undoPlan(r.undo) : null, still: r.undo ? stillThere(r.undo, d) : null, id: r.id, priority: r.priority, what: r.what, who: r.who, detail: r.detail, by: r.byName, found: when(r.seenAt), answer: r.answer, answered: r.answeredBy && r.answeredAt ? `${r.answeredBy}, ${when(r.answeredAt)}` : null, note: r.note });

function ToCheck({ tenantId, open, datasets, canEdit }: { tenantId: string; open: OpenChanges; datasets: Datasets; canEdit: boolean }) {
  if (!open.total && !open.lately.length) return null;
  return <Panel title={open.total ? `Did someone mean to do this? ${open.total} to answer` : 'All important changes have an answer'} note="Changes with high priority, from every assessment that is saved here.">
    {open.rows.length > 0 && <ul className="-my-3 divide-y">{open.rows.slice(0, SHOW).map((r) => <ChangeCheck key={`${r.id}-${r.answer}`} tenantId={tenantId} change={item(r, datasets)} canEdit={canEdit} />)}{open.total > SHOW && <li className="py-3 text-sm text-ink-3">And {(open.total - SHOW).toLocaleString('en-US')} more. They come up when you have answered these.</li>}</ul>}
    {open.lately.length > 0 && <details className={open.rows.length ? 'mt-4 border-t pt-3' : ''}><summary className="cursor-pointer text-sm text-ink-2">Latest answers</summary><ul className="divide-y">{open.lately.map((r) => <ChangeCheck key={`${r.id}-${r.answer}`} tenantId={tenantId} change={item(r, datasets)} canEdit={canEdit} />)}</ul></details>}
  </Panel>;
}

/** A message to each person that the audit log names. */
function AskThem({ tenantId, rows, datasets, lang, canEdit }: { tenantId: string; rows: ChangeLogRow[]; datasets: Datasets; lang: Lang; canEdit: boolean }) {
  const q = changeQuestions(rows.map((r) => ({ id: r.id, what: r.what, who: r.who, detail: r.detail, at: r.byAt, byIds: r.byIds, several: (r.byName ?? '').includes(', ') || r.byIds.length > 1 })), datasets, lang);
  if (!q?.people.length) return null;
  return <Panel title="Ask the person who did it" note="Changes without an answer, in one message each. Lantern sends nothing. When you mark it as sent, they count as being looked into." action={<MessageLanguage tenantId={tenantId} lang={lang} canEdit={canEdit} />}>
    <ul className="-my-3 divide-y">{q.people.slice(0, SHOW).map((p) => <li key={p.id} aria-label={p.name} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-72 text-sm"><p className="flex flex-wrap items-center gap-2"><span className="font-medium">{p.name}</span>{p.off && <Pill tone="medium">Account is turned off</Pill>}{p.shared && <Pill tone="medium">May be shared</Pill>}</p>{p.shared && <p className="text-ink-2">The name is not a person. Ask everyone who can sign in with it.</p>}<p className="text-ink-2">{p.changes.length} {p.changes.length === 1 ? 'change' : 'changes'}{p.email ? `, ${p.email}` : ', a guest. Find the address yourself'}</p>
        <details className="mt-2"><summary className="cursor-pointer text-ink-2">Read the message</summary><pre tabIndex={0} role="region" aria-label={`Message to ${p.name}`} lang={lang} className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-sans whitespace-pre-wrap">{p.message}</pre></details></div>
      <div className="flex flex-col items-start gap-2 sm:items-end"><CodeActions code={p.message} filename={`change-${p.id.slice(0, 8)}.txt`} />{canEdit && <ChangeAsked tenantId={tenantId} person={p.id} name={p.name} changes={p.changes} />}</div>
    </li>)}</ul>
    <p className="mt-3 border-t pt-3 text-sm text-ink-3">{q.people.length > SHOW && `And ${q.people.length - SHOW} more people. `}{q.nobody > 0 && `${q.nobody} ${q.nobody === 1 ? 'change has' : 'changes have'} no person in the log. `}If a change looks wrong, call instead. Whoever has taken over an account can also answer its mail.</p>
  </Panel>;
}

export function ChangesView({ before, after, base, tenantId, canEdit, open, unanswered, lang, log }: { before: { at: Date; datasets: Datasets | null } | null; after: { at: Date; datasets: Datasets }; base: string; tenantId: string; canEdit: boolean; open: OpenChanges; unanswered: ChangeLogRow[]; lang: Lang; /** Set when the saved changes are asked for. */ log: ChangeLogRow[] | null }) {
  const url = `${base}/graph?view=changes`;
  return <div className="space-y-4">
    <ToCheck tenantId={tenantId} open={open} datasets={after.datasets} canEdit={canEdit} />
    <AskThem tenantId={tenantId} rows={unanswered} datasets={after.datasets} lang={lang} canEdit={canEdit} />
    <nav aria-label="Which changes" className="flex flex-wrap gap-1"><Link href={url} aria-current={log ? undefined : 'true'} className={buttonClass(log ? 'ghost' : 'secondary')}>Since the assessment before</Link><Link href={`${url}&all=1`} aria-current={log ? 'true' : undefined} className={buttonClass(log ? 'secondary' : 'ghost')}>All saved changes</Link><Link href={`${base}/reports/changes`} className={buttonClass('ghost')}>Change report</Link></nav>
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
