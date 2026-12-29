import { accessObjects, accessOf, type AccessStart, type Datasets, mapPart, widestAccess } from '@lantern/core';
import { Button, buttonClass, cn, fieldClass, Notice, Panel, Pill } from '@lantern/ui';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { AccessMap } from './access-map';
import { DataTable } from './data-table';

const TYPES: [AccessStart, string][] = [['user', 'People'], ['guest', 'Guests'], ['group', 'Teams and groups'], ['role', 'Roles'], ['app', 'Applications']];
const ASK: Record<AccessStart, string> = { user: 'What this person reaches', guest: 'What this guest reaches', group: 'Who reaches this', role: 'Who has this role', app: 'What this application reaches' };
const LIMIT = 50, MAX_ROWS = 5000;

export function AccessView({ datasets, base, type, q, from }: { datasets: Datasets; base: string; type?: string; q?: string; from?: string }) {
  const all = accessObjects(datasets), view = from ? accessOf(datasets, from) : null, kind = TYPES.find(([k]) => k === type)?.[0] ?? view?.start.type ?? 'user';
  const url = (x: { type?: string; q?: string; from?: string }) => `${base}/graph?${new URLSearchParams(Object.entries({ view: 'access', ...x }).filter((e): e is [string, string] => !!e[1]))}`;
  const needle = (q ?? '').trim().toLowerCase(), found = all.filter((o) => o.type === kind && (!needle || `${o.label} ${o.detail}`.toLowerCase().includes(needle)));
  const part = view && mapPart(view), known = new Set(all.map((o) => o.id));
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[19rem_minmax(0,1fr)]">
      <Panel title="Start from" bodyClass="p-2.5" className={cn('self-start', view && 'max-xl:order-last')}>
        <nav aria-label="Kind of object" className="mb-2.5 flex flex-wrap gap-1">{TYPES.map(([k, l]) => <Link key={k} href={url({ type: k, from: view?.start.id })} aria-current={k === kind ? 'true' : undefined} className={buttonClass(k === kind ? 'secondary' : 'ghost', 'h-7 px-2 text-xs')}>{l}</Link>)}</nav>
        <form action={`${base}/graph`} className="mb-2 flex gap-1.5"><input type="hidden" name="view" value="access" /><input type="hidden" name="type" value={kind} />{view && <input type="hidden" name="from" value={view.start.id} />}
          <label className="relative min-w-0 flex-1"><span className="sr-only">Search {TYPES.find(([k]) => k === kind)![1].toLowerCase()}</span><Search className="absolute top-2 left-2.5 size-4 text-ink-3" /><input key={`${kind}${q}`} type="search" name="q" defaultValue={q} placeholder="Search" className={cn(fieldClass, 'pl-8')} /></label><Button type="submit">Find</Button></form>
        <ul className="max-h-72 overflow-y-auto xl:max-h-[34rem]">{found.slice(0, LIMIT).map((o) => <li key={o.id}><Link href={url({ type: kind, q, from: o.id })} aria-current={o.id === view?.start.id ? 'true' : undefined} className={cn('block rounded-md px-2.5 py-1.5 text-sm hover:bg-hover', o.id === view?.start.id && 'bg-accent-soft')}><span className="block truncate font-medium">{o.label}</span><span className="block truncate text-xs text-ink-3">{o.detail}</span></Link></li>)}</ul>
        {!found.length && <p className="p-2 text-sm text-ink-2">Nothing matches.</p>}
        {found.length > LIMIT && <p className="px-2.5 pt-2 text-xs text-ink-3">Showing {LIMIT} of {found.length.toLocaleString('en-US')}. Search to narrow the list.</p>}
      </Panel>
      {view && part ? <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2 className="text-xl font-semibold">{view.start.label}</h2><p className="text-ink-2">{ASK[view.start.type]}</p><Link href={url({ type: kind })} className="ml-auto text-sm text-ink-2 hover:underline">Clear</Link></div>
        {view.gaps.length > 0 && <Notice tone="medium" title="This answer is not complete">{view.gaps.map((x) => <span key={x} className="block">{x}</span>)}</Notice>}
        {view.notes.length > 0 && <Notice title="Good to know">{view.notes.map((x) => <span key={x} className="block">{x}</span>)}</Notice>}
        {part.edges.length > 0 && <div className="overflow-hidden rounded-lg border bg-sunken">
          {part.hidden > 0 && <p className="border-b bg-surface px-3 py-2 text-sm text-ink-2">The map shows {part.nodes.length} of {view.nodes.length} objects. The list has all of them.</p>}
          <AccessMap key={view.start.id} nodes={part.nodes} edges={part.edges} start={view.start.id} links={Object.fromEntries(part.nodes.filter((n) => known.has(n.id)).map((n) => [n.id, url({ from: n.id })]))} />
        </div>}
        <DataTable key={`t${view.start.id}`} name="access" empty="Nothing matches these filters." columns={[{ key: 'name', label: 'Name' }, { key: 'type', label: 'Type', filter: true }, { key: 'access', label: 'Access', filter: true }, { key: 'how', label: 'Why', filter: true }]}
          rows={view.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: r.start && known.has(r.start) ? url({ from: r.start }) : undefined, sub: r.detail, cells: { name: r.name, type: r.type, access: r.access, how: r.how } }))} />
      </div> : <Start datasets={datasets} url={url} missing={!!from} />}
    </div>
  );
}

function Start({ datasets, url, missing }: { datasets: Datasets; url: (x: { from: string }) => string; missing: boolean }) {
  const people = widestAccess(datasets), groups = datasets.groups.data ?? [], guests = [...groups].filter((g) => g.guestIds.length).sort((a, b) => b.guestIds.length - a.guestIds.length || a.displayName.localeCompare(b.displayName)).slice(0, 8);
  const line = 'flex items-baseline justify-between gap-3 py-2 hover:text-accent';
  return <div className="min-w-0 space-y-4">
    {missing && <Notice tone="medium">That object is not in the latest assessment.</Notice>}
    <p className="text-ink-2">Choose a person, a team, a role or an application. You see what it reaches, and why.</p>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title="People in the most teams">{people.length ? <ul className="-my-2 divide-y text-sm">{people.map((x) => <li key={x.id}><Link href={url({ from: x.id })} className={line}><span className="font-medium">{x.label}{x.guest && <> <Pill>Guest</Pill></>}</span><span className="shrink-0 text-ink-2">{x.spaces} {x.spaces === 1 ? 'team' : 'teams'}{x.roles > 0 && `, ${x.roles} ${x.roles === 1 ? 'role' : 'roles'}`}</span></Link></li>)}</ul> : <p className="text-sm text-ink-2">No members are stored in this assessment. Run a new one.</p>}</Panel>
      <Panel title="Teams with the most guests">{guests.length ? <ul className="-my-2 divide-y text-sm">{guests.map((g) => <li key={g.id}><Link href={url({ from: `group:${g.id}` })} className={line}><span className="font-medium">{g.displayName}</span><span className="shrink-0 text-ink-2">{g.guestIds.length} {g.guestIds.length === 1 ? 'guest' : 'guests'}</span></Link></li>)}</ul> : <p className="text-sm text-ink-2">No team or group has guests in the collected data.</p>}</Panel>
    </div>
  </div>;
}
