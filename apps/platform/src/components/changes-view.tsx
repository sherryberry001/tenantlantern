import { accessChanges, type Datasets } from '@lantern/core';
import { Empty, Notice } from '@lantern/ui';
import { History } from 'lucide-react';
import { DataTable } from './data-table';
import { when } from './shared';

const MAX_ROWS = 5000;
export function ChangesView({ before, after, base }: { before: { at: Date; datasets: Datasets | null } | null; after: { at: Date; datasets: Datasets }; base: string }) {
  if (!before?.datasets) return <Empty icon={History} title="Nothing to compare with yet">Run a second assessment. Lantern then shows what changed in access, settings and email domains in between.</Empty>;
  const { changes, gaps, log } = accessChanges(before.datasets, after.datasets), high = changes.filter((c) => c.priority === 'high').length;
  return <div className="space-y-4">
    <p className="text-ink-2">Between {when(before.at)} and {when(after.at)}: <span className="font-medium text-ink">{changes.length.toLocaleString('en-US')} {changes.length === 1 ? 'change' : 'changes'}</span>{high > 0 && `, ${high} to look at first`}.</p>
    {gaps.length > 0 && <Notice tone="medium" title="This comparison is not complete">{gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    {changes.length ? <DataTable name="access-changes" columns={[{ key: 'who', label: 'Who or what' }, { key: 'what', label: 'Change', filter: true }, { key: 'detail', label: 'Details', wide: true }, ...(log.read ? [{ key: 'by', label: 'Changed by' }, { key: 'when', label: 'When (UTC)', kind: 'date' as const }] : []), { key: 'priority', label: 'Priority', kind: 'severity', filter: true }]}
      rows={changes.slice(0, MAX_ROWS).map((c) => ({ id: c.id, href: c.page ? `${base}/${c.page}` : c.start ? `${base}/graph?${new URLSearchParams({ view: 'access', from: c.start })}` : undefined, cells: { priority: c.priority, what: c.what, who: c.who, detail: c.detail, ...(log.read ? { by: c.by?.who ?? 'Not in the log', when: c.by ? new Date(c.by.at).toISOString().slice(0, 16).replace('T', ' ') : 'Not known' } : {}) } }))} /> : <p className="rounded-lg border bg-surface p-4 text-sm text-ink-2">{gaps.length ? 'No change was found in the data that could be compared.' : 'No change in roles, teams, applications, policies, accounts, settings or email domains.'}</p>}
    <Notice>A change is not a problem by itself. High priority means it can give wide access or weaken protection, so check that someone meant to do it. {log.read ? <>Names come from the audit log in Entra ID. If several people did the same kind of change to the same thing, all are named, latest first. An app can have acted for a person. Changes in SharePoint settings and DNS are not in that log.{log.note && ` ${log.note}`}</> : 'The audit log in Entra ID was not read in the latest assessment, so Lantern cannot say who made the change.'}</Notice>
  </div>;
}
