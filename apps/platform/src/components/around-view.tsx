import type { Changer, WayGroup, WaysAround } from '@lantern/core';
import { Empty, Notice, Panel, Pill } from '@lantern/ui';
import { DoorOpen } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from './data-table';

const SHOWN = 10, OWNERS = 5, TONE = { High: 'high', Medium: 'medium', 'Not known': 'muted', Low: 'good' } as const;
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export function AroundView({ around: a, base }: { around: WaysAround | null; base: string }) {
  if (!a) return <Empty icon={DoorOpen} title="This could not be worked out">Lantern needs the Conditional Access policies to know what someone could get around.</Empty>;
  const access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`, open = a.groups.filter((g) => g.level === 'High').length, weak = a.changers.filter((c) => c.weak).length;
  const card = (g: WayGroup) => <li key={g.id} aria-label={g.name} className="rounded-lg border bg-surface p-4">
    <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{g.start ? <Link href={access(g.start)} className="inline-block py-0.5 break-words hover:underline">{g.name}</Link> : g.name}</h2><Pill tone={TONE[g.level]}>{g.level}</Pill><span className="text-sm text-ink-3">{g.type}</span></div>
    <p className="mt-1">{g.why}.</p>
    <dl className="mt-3 grid gap-x-6 gap-y-3 border-t pt-3 text-sm sm:grid-cols-3">
      {g.out.length > 0 && <div><dt className="text-ink-3">Lets people out of</dt>{g.out.map((p, i) => <dd key={i}>{p}</dd>)}</div>}
      {g.only.length > 0 && <div><dt className="text-ink-3">Decides who is covered by</dt>{g.only.map((p, i) => <dd key={i}>{p}</dd>)}</div>}
      <div><dt className="text-ink-3">In it now</dt><dd>{g.members === null ? 'Not known' : count(g.members, 'account')}{!!g.admins && `, ${g.admins} with an admin role that matters here`}</dd></div>
      <div><dt className="text-ink-3">Owners</dt>{g.owners === null ? <dd>Not known</dd> : g.owners.length === 0 ? <dd>No active person</dd> : <>{g.owners.slice(0, OWNERS).map((o) => <dd key={o.id}><Link href={access(o.start)} className="inline-block py-1 underline">{o.name}</Link>{o.guest && ', guest'}</dd>)}{g.owners.length > OWNERS && <dd>and {g.owners.length - OWNERS} more</dd>}</>}</div>
    </dl>
    <p className="mt-3 border-t pt-3 text-sm"><span className="font-medium">What to do:</span> {g.fix}.{g.trial && ' The policy only reports so far, so do this before you turn it on.'}</p>
  </li>;
  return <div className="space-y-4">
    {a.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{a.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{a.groups.length ? `Your sign-in policies depend on ${count(a.groups.length, 'group')}. Whoever can change the members decides who the policies apply to.${open ? ` ${open === 1 ? 'One of them is' : `${open} of them are`} open to people who should not decide that.` : ''}` : 'No sign-in policy uses a group to let people in or out, so nobody can get around one by joining a group.'}</p>
    <ul className="space-y-4">{a.groups.slice(0, SHOWN).map(card)}</ul>
    {a.groups.length > SHOWN && <details><summary className="cursor-pointer py-1 text-sm font-medium">Show {a.groups.length - SHOWN} more groups</summary><ul className="mt-2 space-y-4">{a.groups.slice(SHOWN).map(card)}</ul></details>}
    <Panel title="Who can change the rules" note={`${count(a.changers.length, 'person or app', 'people and apps')} can change the policies${a.groups.length ? ' or the groups they use' : ''}.${weak ? ` Start with the ${weak === 1 ? 'one that has' : `${weak} that have`} something to look at.` : ''}`}>
      <DataTable name="who-can-change-the-rules" columns={[{ key: 'name', label: 'Name' }, { key: 'look', label: 'Look at this', wide: true }, { key: 'can', label: 'Can change', kind: 'pill', filter: true, tones: { 'Policies and groups': 'high', Policies: 'high', Groups: 'medium' } }, { key: 'how', label: 'Through', kind: 'tags' }, { key: 'type', label: 'Type', filter: true, hideOnMobile: true }]}
        rows={a.changers.map((c: Changer) => ({ id: c.id, href: access(c.start), cells: { name: c.name, look: c.weak, can: c.can, how: c.how, type: c.type } }))} />
    </Panel>
    <Notice>The roles and permissions come from Microsoft&apos;s own lists. Administrators for Teams, Exchange, SharePoint and Intune can also change the members of some groups, which is easy to forget. Lantern does not read custom roles, roles that a person can activate, or who owns a group inside another group. A role-assignable group can only be changed by its owners and the highest administrators. An emergency account should be an exception by name.</Notice>
  </div>;
}
