import type { TidyTeams } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { Archive } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000, SHOWN = 6;
const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
export function TidyView({ tidy: t, base }: { tidy: TidyTeams | null; base: string }) {
  if (!t) return <Empty icon={Archive} title="Activity could not be read">Lantern needs the groups and the activity reports from Microsoft. If the latest assessment is from before version 0.51, run a new one.</Empty>;
  const access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`, open = t.rows.filter((r) => r.advice !== 'Leave alone'), alone = open.filter((r) => !r.owners.length).length, guests = open.filter((r) => r.guests).length;
  const ask = (a: (typeof t.asks)[number]) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-64"><Link href={access(`user:${a.id}`)} className="font-medium hover:underline">{a.name}</Link><p className="text-sm text-ink-2">{a.teams.slice(0, 5).join(', ')}{a.teams.length > 5 && ` and ${a.teams.length - 5} more`}</p></div><CodeActions code={a.message} filename={`unused-teams-${a.id.slice(0, 8)}.txt`} /></li>;
  return <div className="space-y-4">
    {t.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{t.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{open.length ? `Nothing has happened in ${open.length} of ${t.known.toLocaleString('en-US')} teams and groups for ${t.days} days: no mail, files, chat or meetings. ${open.length === 1 ? 'It holds' : 'They hold'} ${size(t.storageBytes)}${guests ? `, and guests can still open ${open.length === 1 ? 'it' : `${guests} of them`}` : ''}. Copilot can use old files in its answers for everyone who has access.` : `No team or group that could be judged has been quiet for ${t.days} days.`}</p>
    {t.asks.length > 0 && <Panel title="Who to ask" note="One owner for each team. The message asks if it can go. Lantern sends nothing.">
      <ul className="-my-3 divide-y">{t.asks.slice(0, SHOWN).map(ask)}</ul>
      {t.asks.length > SHOWN && <details className="mt-3 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show {t.asks.length - SHOWN} more</summary><ul className="divide-y">{t.asks.slice(SHOWN).map(ask)}</ul></details>}
      {alone > 0 && <p className="mt-3 border-t pt-2 text-sm text-ink-2">{alone} {alone === 1 ? 'has' : 'have'} no active owner to ask. Ask a member, or decide yourself.</p>}
    </Panel>}
    <DataTable name="unused-teams" empty={t.rows.length ? 'Nothing matches these filters.' : 'Nothing is unused.'} columns={[{ key: 'name', label: 'Team or group' }, { key: 'advice', label: 'Advice', kind: 'pill', filter: true, tones: { Archive: 'medium', 'Probably empty': 'medium', 'Ask the owner': 'low' } }, { key: 'why', label: 'Why', wide: true }, { key: 'last', label: 'Last used', kind: 'date' }, { key: 'owners', label: 'Active owners' }, { key: 'members', label: 'Members', kind: 'number', hideOnMobile: true }, { key: 'guests', label: 'Guests', kind: 'number', hideOnMobile: true }, { key: 'files', label: 'Files', kind: 'number', hideOnMobile: true }]}
      rows={t.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: `${access(`group:${r.id}`)}&show=delete`, sub: r.type, cells: { name: r.name, advice: r.advice, why: r.why, last: day(r.last), owners: r.owners.join(', ') || null, members: r.members, guests: r.guests, files: r.files } }))} />
    {t.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    {t.script && <Panel title="Archive them" note={`The ${t.scripted === 1 ? 'team' : `${t.scripted} teams`} in the list, not the groups. Ask the owner before you use it.`} action={<CodeActions code={t.script} filename="archive-teams.ps1" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{t.script}</pre></details>
      <p className="mt-2 text-sm text-ink-2">An archived team can be read but not written in, and an owner can open it again. Access stays, so remove guests on their own. Run it with -WhatIf first. Lantern never runs it.</p>
    </Panel>}
    <Notice title="Before you delete anything">A deleted team or group can be restored for 30 days. After that the mail, files and chat are gone, unless a retention policy keeps them. Something can matter without being used, such as contracts or a finished project. Lantern does not see if a team is already archived, or if another system uses the group.</Notice>
  </div>;
}
