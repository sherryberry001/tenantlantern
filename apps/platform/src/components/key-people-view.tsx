import { keyPeople, type Datasets, type KeyPerson, type Lang } from '@lantern/core';
import { Empty, Notice, Pill } from '@lantern/ui';
import { UserRound } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { day } from './shared';

const SHOWN = 10, MOST = 200, ITEMS = 6, TONE = { High: 'high', Medium: 'medium', Low: 'muted' } as const;
const Part = ({ title, items, more }: { title: string; items: React.ReactNode[]; more: string }) => items.length === 0 ? null : <div className="min-w-0"><h3 className="text-sm font-medium">{title} <span className="font-normal text-ink-3">{items.length}</span></h3><ul className="mt-1 space-y-1 text-sm">{items.slice(0, ITEMS)}</ul>{items.length > ITEMS && <details className="mt-1 text-sm"><summary className="cursor-pointer py-1 text-accent">Show {items.length - ITEMS} more {more}</summary><ul className="space-y-1">{items.slice(ITEMS)}</ul></details>}</div>;

export function KeyPeopleView({ datasets, base, now, inactiveDays, lang }: { datasets: Datasets; base: string; now: Date; inactiveDays: number; lang: Lang }) {
  const k = keyPeople(datasets, now, inactiveDays, lang); if (!k) return <Empty icon={UserRound} title="This could not be read">Lantern needs users, and teams, apps or admin roles.</Empty>;
  const access = (from: string, show?: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from, ...(show ? { show } : {}) })}`, link = (from: string, name: string) => <Link href={access(from)} className="inline-block max-w-full py-0.5 font-medium break-words hover:underline">{name}</Link>, high = k.rows.filter((r) => r.level === 'High').length;
  const card = (p: KeyPerson) => <li key={p.id} aria-label={p.name} className="rounded-lg border bg-surface p-4">
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3"><div className="min-w-0 flex-1 basis-72"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{link(p.start, p.name)}</h2><Pill tone={TONE[p.level]}>{p.level}</Pill></div><p className="text-sm text-ink-2">{p.worst}.</p></div><CodeActions code={p.message} filename={`handover-${p.id.slice(0, 8)}.txt`} /></div>
    <div className="mt-3 grid gap-4 border-t pt-3 sm:grid-cols-2 lg:grid-cols-3">
      <Part title="Only one with the role" more="roles" items={p.roles.map((r) => <li key={r.id}>{link(`role:${r.id}`, r.name)}{r.covered && <span className="block text-ink-3">A Global Administrator can step in</span>}</li>)} />
      <Part title="Only active owner of apps" more="apps" items={p.apps.map((a) => <li key={a.id ?? a.name}>{a.id ? link(`app:${a.id}`, a.name) : <span className="font-medium">{a.name}</span>}<span className="block text-ink-3">{a.used === false ? 'No recent use. ' : ''}Works until {day(a.ends)}</span></li>)} />
      <Part title="Only active owner of teams" more="teams" items={p.teams.map((t) => <li key={t.id}>{link(`group:${t.id}`, t.name)}<span className="block text-ink-3">{t.standIn ? `Could share it: ${t.standIn}` : 'No member to suggest'}</span></li>)} />
    </div>
    {p.standIn && p.teams.length > 1 && <p className="mt-3 border-t pt-3 text-sm text-ink-2">Knows the same teams best: <Link href={access(`user:${p.standIn.id}`)} className="text-ink underline">{p.standIn.name}</Link>, member of {p.standIn.teams} of the {p.teams.length}.</p>}
  </li>;
  return <div className="space-y-4">
    {k.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{k.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{k.rows.length ? `${k.rows.length.toLocaleString('en-US')} ${k.rows.length === 1 ? 'person is' : 'people are'} alone with a team, an app or an admin role.${high ? ` For ${high} of them it matters soon, or a lot.` : ''}${k.top && k.top.people > 1 ? ` If the ${k.top.people} with the most teams were away at once, ${k.top.teams.toLocaleString('en-US')} of ${k.top.of.toLocaleString('en-US')} teams and groups would have no active owner.` : ''}` : 'Lantern found nothing that depends on one person.'}</p>
    {k.rows.length > 0 && <p className="text-sm text-ink-3">Copy or download gives a handover note for the person to fill in. Lantern sends nothing.</p>}
    <ul className="space-y-4">{k.rows.slice(0, SHOWN).map(card)}</ul>
    {k.rows.length > SHOWN && <details><summary className="cursor-pointer py-1 text-sm font-medium">Show {Math.min(k.rows.length, MOST) - SHOWN} more people</summary><ul className="mt-2 space-y-4">{k.rows.slice(SHOWN, MOST).map(card)}</ul>{k.rows.length > MOST && <p className="mt-2 text-sm text-ink-3">And {k.rows.length - MOST} more that are not shown.</p>}</details>}
    <Notice>This is about what Microsoft 365 knows: owners and roles. It says nothing about how important a person is, and what someone alone knows how to do is not visible here. Accounts that are turned off, not used or marked as a system do not count as someone who can step in. Add a second owner under <Link href={`${base}/graph?view=owners`} className="underline">Owners</Link>. Roles that a person can activate are not read.</Notice>
  </div>;
}
