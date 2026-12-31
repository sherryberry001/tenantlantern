import { type Datasets, type Lang, outsideCompanies } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { Building2 } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000, SHOWN = 6;
const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export function OutsideView({ datasets, base, now, inactiveDays, lang }: { lang: Lang; datasets: Datasets; base: string; now: Date; inactiveDays: number }) {
  const o = outsideCompanies(datasets, now, inactiveDays, lang);
  if (!o) return <Empty icon={Building2} title="Users could not be read">Lantern needs them to know who comes from outside.</Empty>;
  const quiet = o.rows.filter((r) => r.state === 'Nobody signs in').length, mail = o.rows.filter((r) => r.kind === 'Private mail').reduce((t, r) => t + r.people, 0), ask = (a: (typeof o.asks)[number]) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-64"><Link href={`${base}/graph?${new URLSearchParams({ view: 'access', from: `user:${a.id}` })}`} className="font-medium hover:underline">{a.name}</Link><p className="text-sm text-ink-2">{a.companies.slice(0, 5).join(', ')}{a.companies.length > 5 && ` and ${a.companies.length - 5} more`}</p></div><CodeActions code={a.message} filename={`outside-${a.id.slice(0, 8)}.txt`} /></li>;
  return <div className="space-y-4">
    {o.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{o.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{o.rows.length ? `${count(o.people, 'person', 'people')} from outside, from ${count(o.rows.length, 'place', 'places')}.${quiet ? ` In ${quiet} of them nobody has signed in for ${inactiveDays} days.` : ''}${mail ? ` ${count(mail, 'person uses', 'people use')} a private mail address, so you cannot see who they work for.` : ''}` : 'No accounts from outside were found.'}</p>
    {o.asks.length > 0 && <Panel title="Who to ask" note="The person who owns most of the teams they can open. Each message only names teams that person owns. Lantern sends nothing.">
      <ul className="-my-3 divide-y">{o.asks.slice(0, SHOWN).map(ask)}</ul>
      {o.asks.length > SHOWN && <details className="mt-3 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show {o.asks.length - SHOWN} more</summary><ul className="divide-y">{o.asks.slice(SHOWN).map(ask)}</ul></details>}
    </Panel>}
    {o.rows.some((r) => r.kind === 'Company') && <p className="text-sm text-ink-2">Open a company to see everything it still has here, and how to close it when you stop working together.</p>}
    <DataTable name="outside-companies" empty={o.rows.length ? 'Nothing matches these filters.' : 'Nobody from outside.'} columns={[{ key: 'name', label: 'Comes from' }, { key: 'state', label: 'Use', kind: 'pill', filter: true, tones: { 'Nobody signs in': 'medium', Waiting: 'low', 'In use': 'good' } }, { key: 'people', label: 'People', kind: 'number' }, { key: 'active', label: 'Active', kind: 'number', hideOnMobile: true }, { key: 'last', label: 'Last sign-in', kind: 'date', hideOnMobile: true }, { key: 'spaces', label: 'Teams and groups', kind: 'tags' }, { key: 'look', label: 'Worth a look', wide: true }, { key: 'ask', label: 'Ask' }, { key: 'kind', label: 'Type', filter: true, hideOnMobile: true }]}
      rows={o.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: r.kind === 'Company' ? `${base}/graph?${new URLSearchParams({ view: 'outside', company: r.name })}` : `${base}/identity?${new URLSearchParams({ view: 'guests', q: r.query })}`, cells: { name: r.name, state: r.state, people: r.people, active: r.state === 'Not known' ? null : r.active, last: day(r.last), spaces: r.spaces, look: r.look.join('. ') || null, ask: r.ask ?? (r.spaces.length ? 'No active owner' : null), kind: r.kind } }))} />
    {o.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    {o.domains.length > 0 && <Panel title="Domains in use" note="A start for a list of allowed domains, if you want to limit sharing. Private mail and places where nobody signs in are left out." action={<CodeActions code={`${o.domains.join('\n')}\n`} filename="domains-in-use.txt" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show {count(o.domains.length, 'domain', 'domains')}</summary><p className="mt-2 font-mono text-sm break-words">{o.domains.join(', ')}</p></details>
      <p className="mt-2 text-sm text-ink-2">Agree on it with the business first. People you share with through links, without an account here, are not in it.</p>
    </Panel>}
    <Notice>The company is read from the address each person was invited with. One company can have several domains, and they are listed one by one. A sign-in shows that the account is used, not that you still need it. Lantern does not see single files that are shared with them.</Notice>
  </div>;
}
