import { type Datasets, type ExitPerson, type Lang, supplierExit } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { Building2 } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { Steps } from './plan-steps';
import { PrintButton } from './print-button';
import { day } from './shared';

const TEAMS = 12, pre = 'mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs', STATE: Record<ExitPerson['state'], string> = { On: 'Can sign in', Waiting: 'Invited', Off: 'Turned off' };
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export function ExitView({ company, datasets, base, now, inactiveDays, lang }: { company: string; datasets: Datasets; base: string; now: Date; inactiveDays: number; lang: Lang }) {
  const x = supplierExit(datasets, company, now, inactiveDays, lang), url = (o: { from?: string }) => `${base}/graph?${new URLSearchParams({ view: 'access', from: o.from ?? '' })}`, back = <Link href={`${base}/graph?view=outside`} className="no-print inline-block py-1 text-sm text-accent underline">All companies</Link>;
  if (!x) return <div className="space-y-4">{back}<Empty icon={Building2} title="Nobody from that company was found">It is not in the latest assessment, or it is a private mail service.</Empty></div>;
  const on = x.people.filter((p) => p.state !== 'Off').length, file = x.domain.replace(/[^a-z0-9.-]/g, '');
  return <div className="space-y-4">
    {back}
    <h2 className="text-xl font-semibold break-words">When you stop working with {x.domain}</h2>
    {x.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{x.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{on ? `${count(on, 'account')} from there can still get in` : 'All accounts from there are turned off'}. Together they are in {count(x.teams.length, 'team or group', 'teams and groups')}{x.apps.length > 0 && `, and ${count(x.apps.length, 'app')} may be theirs`}.</p>
    <Panel title="What to do, in this order" note="Nothing happens until you do it yourself." action={<PrintButton />}><Steps steps={x.steps} url={url} /></Panel>
    {x.script && <Panel title={`Script to turn off ${count(x.scripted, 'account')}`} note="Leaves accounts with an admin role alone, deletes nothing, and -Undo turns them on again. Run it with -WhatIf first. Lantern never runs it." className="no-print" action={<CodeActions code={x.script} filename={`close-${file}.ps1`} />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className={pre}>{x.script}</pre></details></Panel>}
    <Panel title="Message to the company" note="Fill in the date. Lantern sends nothing." className="no-print" action={<CodeActions code={x.letter} filename={`goodbye-${file}.txt`} />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Read the message</summary><pre tabIndex={0} role="region" aria-label="Message" className={`${pre} whitespace-pre-wrap`}>{x.letter}</pre></details></Panel>
    <DataTable name="company-accounts" columns={[{ key: 'name', label: 'Account' }, { key: 'state', label: 'State', kind: 'pill', filter: true, tones: { 'Can sign in': 'medium', Invited: 'low' } }, { key: 'roles', label: 'Admin roles', kind: 'tags' }, { key: 'teams', label: 'Teams', kind: 'number' }, { key: 'last', label: 'Last sign-in', kind: 'date', hideOnMobile: true }, { key: 'hand', label: 'Not in the script', wide: true, hideOnMobile: true }]}
      rows={x.people.map((p) => ({ id: p.id, href: url({ from: p.start }), sub: p.email, cells: { name: p.name, state: STATE[p.state], roles: p.roles, teams: p.teams, last: p.last === undefined ? 'Not readable' : day(p.last), hand: p.byHand } }))} />
    {x.teams.length > 0 && <Panel title="Where they are" note="The people who own these may want to know first.">
      <ul className="grid gap-x-6 text-sm sm:grid-cols-2">{x.teams.slice(0, TEAMS).map((t) => <li key={t.id} className="py-0.5"><Link href={url({ from: `group:${t.id}` })} className="inline-block py-1 font-medium hover:underline">{t.name}</Link> <span className="text-ink-3">{count(t.people, 'person', 'people')}</span></li>)}</ul>
      {x.teams.length > TEAMS && <p className="mt-2 text-sm text-ink-3">And {x.teams.length - TEAMS} more.</p>}
    </Panel>}
    <Notice>The accounts are found through the address each person was invited with. If the company has several domains, look at each one. Apps are found through their owner, or because the publisher or the app has a similar name, so some can be missing and some can belong to someone else.</Notice>
  </div>;
}
