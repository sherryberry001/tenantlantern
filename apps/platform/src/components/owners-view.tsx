import { type Datasets, type Lang, ownership } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';

const MAX_ROWS = 5000, SHOWN = 6;
export function OwnersView({ datasets, base, now, inactiveDays, lang }: { lang: Lang; datasets: Datasets; base: string; now: Date; inactiveDays: number }) {
  const o = ownership(datasets, now, inactiveDays, lang), access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`;
  if (!o) return <Empty icon={UserPlus} title="Users or groups could not be read">Lantern needs both to know who owns what.</Empty>;
  const nobody = o.rows.filter((r) => r.state === 'Nobody').length;
  return <div className="space-y-4">
    {o.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{o.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{o.rows.length ? `Of ${o.total.toLocaleString('en-US')} teams and groups, ${nobody} ${nobody === 1 ? 'has' : 'have'} no active owner and ${o.rows.length - nobody} ${o.rows.length - nobody === 1 ? 'depends' : 'depend'} on one person.${o.hidden ? ` ${o.hidden} of them ${o.hidden === 1 ? 'has' : 'have'} two owners or more on paper.` : ''}` : o.total ? `All ${o.total.toLocaleString('en-US')} teams and groups that could be read have at least two active owners.` : 'There are no teams or groups with known owners.'}</p>
    {o.alone.length > 0 && <Panel title="People who are alone" note="Ask them first. They know who could share the job. Each button gives you a message to send.">
      <ul className="-my-3 divide-y">{o.alone.slice(0, SHOWN).map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-64"><Link href={access(`user:${a.id}`)} className="font-medium hover:underline">{a.name}</Link><p className="text-sm text-ink-2">{a.spaces.slice(0, 5).join(', ')}{a.spaces.length > 5 && ` and ${a.spaces.length - 5} more`}</p></div><CodeActions code={a.message} filename={`owner-${a.id.slice(0, 8)}.txt`} /></li>)}</ul>
      {o.alone.length > SHOWN && <p className="mt-3 border-t pt-2 text-sm text-ink-3">And {o.alone.length - SHOWN} more people. They are in the table.</p>}
    </Panel>}
    <DataTable name="owners" empty={o.rows.length ? 'Nothing matches these filters.' : 'Nothing depends on one person.'} columns={[{ key: 'name', label: 'Team or group' }, { key: 'state', label: 'Depends on', kind: 'pill', filter: true, tones: { Nobody: 'high', 'One person': 'medium' } }, { key: 'owners', label: 'Owners now', wide: true }, { key: 'suggested', label: 'Could be asked', wide: true }, { key: 'members', label: 'Members', kind: 'number', hideOnMobile: true }, { key: 'type', label: 'Type', filter: true, hideOnMobile: true }]}
      rows={o.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: access(`group:${r.id}`), cells: { name: r.name, state: r.state, owners: r.owners, suggested: r.suggested.map((s) => `${s.name} (${s.why})`).join(', ') || 'No active member. Check if it can be archived', members: r.members, type: r.type } }))} />
    {o.rows.length > MAX_ROWS && <Notice>Showing the first {MAX_ROWS.toLocaleString('en-US')} of {o.rows.length.toLocaleString('en-US')}.</Notice>}
    {o.script && <Panel title="Add the suggested owners" note={`The first suggestion for ${o.scripted} ${o.scripted === 1 ? 'team or group' : 'teams and groups'}. Ask each person before you use it.`} action={<CodeActions code={o.script} filename="add-owners.ps1" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{o.script}</pre></details>
      <p className="mt-2 text-sm text-ink-2">Remove the lines you do not want, and run it with -WhatIf first. Lantern never runs it.</p>
    </Panel>}
    <Notice>An owner counts as active when the account is on and has signed in during the last {inactiveDays} days. Suggestions are members with a recent sign-in, and people who already own something come first. The first choice is spread, so that nobody gets everything. Lantern does not see who does the work in a team, so treat them as a start. If a suggestion is a test account or used by a system, open the account and mark it.</Notice>
  </div>;
}
