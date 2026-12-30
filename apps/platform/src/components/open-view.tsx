import type { OpenSpaces } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { DoorOpen } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';

const MAX_ROWS = 5000, SHOWN = 6;
export function OpenView({ open: o, base }: { open: OpenSpaces | null; base: string }) {
  if (!o) return <Empty icon={DoorOpen} title="Teams and groups could not be read">Lantern needs them to know what is open to everyone.</Empty>;
  const c = o.count, access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`, alone = o.rows.filter((r) => !r.owners.length && (r.advice === 'Close first' || r.advice === 'Ask the owner')).length;
  const ask = (a: (typeof o.asks)[number]) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-64"><Link href={access(`user:${a.id}`)} className="font-medium hover:underline">{a.name}</Link><p className="text-sm text-ink-2">{a.spaces.slice(0, 5).join(', ')}{a.spaces.length > 5 && ` and ${a.spaces.length - 5} more`}</p></div><CodeActions code={a.message} filename={`open-${a.id.slice(0, 8)}.txt`} /></li>;
  return <div className="space-y-4">
    {o.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{o.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{o.rows.length ? `${o.rows.length} of ${o.total.toLocaleString('en-US')} teams and groups ${o.rows.length === 1 ? 'is' : 'are'} public. ${o.staff ? `All ${o.staff.toLocaleString('en-US')} people in the organisation` : 'Everyone in the organisation'} can open the files there, and Copilot can use them in its answers.${c['Close first'] ? ` ${c['Close first']} of them ${c['Close first'] === 1 ? 'looks' : 'look'} sensitive.` : ''}` : 'No team or group that could be read is public.'}</p>
    {o.asks.length > 0 && <Panel title="Who to ask" note="One owner for each team. The message explains what public means and asks if it should be. Lantern sends nothing.">
      <ul className="-my-3 divide-y">{o.asks.slice(0, SHOWN).map(ask)}</ul>
      {o.asks.length > SHOWN && <details className="mt-3 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show {o.asks.length - SHOWN} more</summary><ul className="divide-y">{o.asks.slice(SHOWN).map(ask)}</ul></details>}
      {alone > 0 && <p className="mt-3 border-t pt-2 text-sm text-ink-2">{alone} {alone === 1 ? 'has' : 'have'} no active owner to ask. <Link href={`${base}/graph?view=owners`} className="text-accent underline">Find an owner</Link></p>}
    </Panel>}
    <DataTable name="open-to-everyone" empty={o.rows.length ? 'Nothing matches these filters.' : 'Nothing is public.'} columns={[{ key: 'name', label: 'Team or group' }, { key: 'advice', label: 'Advice', kind: 'pill', filter: true, tones: { 'Close first': 'high', 'Ask the owner': 'medium', 'Probably for everyone': 'good' } }, { key: 'why', label: 'Why', wide: true }, { key: 'owners', label: 'Active owners' }, { key: 'members', label: 'Members', kind: 'number', hideOnMobile: true }, ...(o.rows.some((r) => r.files !== null) ? [{ key: 'files', label: 'Files', kind: 'number' as const, hideOnMobile: true }] : []), { key: 'label', label: 'Sensitivity label', filter: true, hideOnMobile: true }]}
      rows={o.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: access(`group:${r.id}`), sub: r.type, cells: { name: r.name, advice: r.advice, why: r.why, owners: r.owners.join(', ') || null, members: r.members, files: r.files, label: r.label } }))} />
    {o.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    {o.script && <Panel title="Make them private" note={`Only the ${o.scripted === 1 ? 'one' : o.scripted} under Close first. Ask the owner before you use it.`} action={<CodeActions code={o.script} filename="make-private.ps1" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{o.script}</pre></details>
      <p className="mt-2 text-sm text-ink-2">People who are not members lose access. Run it with -WhatIf first. Lantern never runs it. <Link href={`${base}/what-if?change=private-groups`} className="text-accent underline">See who is affected</Link></p>
    </Panel>}
    <Notice>The advice comes from the name, the label and the number of members. Lantern does not read the files, so a team with a harmless name can still hold something sensitive. The owner knows best.</Notice>
  </div>;
}
