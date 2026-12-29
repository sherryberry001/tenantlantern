import { type Datasets, unusedAccess } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { Hourglass } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';

const MAX_ROWS = 5000;
const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export function UnusedView({ datasets, base, now, inactiveDays }: { datasets: Datasets; base: string; now: Date; inactiveDays: number }) {
  const u = unusedAccess(datasets, now, inactiveDays), access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`;
  if (!u) return <Empty icon={Hourglass} title="Users could not be read">Lantern needs them to know which access is unused.</Empty>;
  return <div className="space-y-4">
    {u.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{u.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    {u.start && <Panel title="Where to start" note={`${count(u.start.accounts, 'account', 'accounts')} with ${count(u.start.memberships, 'team membership', 'team memberships')}. Turned off, or guests who do not sign in, and nothing found to settle first.`} action={<CodeActions code={u.start.script} filename="remove-unused-access.ps1" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{u.start.script}</pre></details>
      <p className="mt-2 text-sm text-ink-2">Read it, remove the lines you want to keep, and run it with -WhatIf first. Lantern never runs it.</p>
    </Panel>}
    <DataTable name="unused-access" empty={u.accounts.length ? 'Nothing matches these filters.' : 'No unused access was found.'} columns={[{ key: 'name', label: 'Account' }, { key: 'reason', label: 'Why', kind: 'pill', filter: true }, { key: 'first', label: 'Settle first' }, { key: 'detail', label: 'Last sign-in', hideOnMobile: true }, { key: 'roles', label: 'Admin roles', kind: 'tags', hideOnMobile: true }, { key: 'spaces', label: 'Teams', kind: 'number', hideOnMobile: true }, { key: 'type', label: 'Type', filter: true, hideOnMobile: true }]}
      rows={u.accounts.slice(0, MAX_ROWS).map((x) => ({ id: x.id, href: access(x.id), sub: x.email, cells: { name: x.name, reason: x.reason, detail: x.detail, type: x.type, roles: x.roles, spaces: x.spaces, first: x.first.join('. ') || null } }))} />
    {u.accounts.length > MAX_ROWS && <Notice>Showing the first {MAX_ROWS.toLocaleString('en-US')} of {u.accounts.length.toLocaleString('en-US')} accounts.</Notice>}
    {u.quiet.length > 0 && <Panel title="Teams and groups where nobody signs in" note="Every member and owner is turned off, never accepted, or has stopped signing in. Check the files before you archive or delete anything.">
      <ul className="-my-1 grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">{u.quiet.slice(0, 30).map((g) => <li key={g.id} className="flex min-w-0 items-baseline justify-between gap-3 py-1"><Link href={access(g.id)} className="min-w-0 truncate py-0.5 font-medium hover:underline">{g.name}</Link><span className="shrink-0 text-ink-2">{count(g.people, 'person', 'people')}</span></li>)}</ul>
      {u.quiet.length > 30 && <p className="mt-2 text-sm text-ink-3">And {u.quiet.length - 30} more.</p>}
    </Panel>}
    <Notice>Unused means turned off, a guest who has not accepted after {inactiveDays} days, or no sign-in for {inactiveDays} days. Microsoft records sign-ins for the account, not for each team or role, so an active person can still have access they never use. The owners can answer that under Reviews.</Notice>
  </div>;
}
