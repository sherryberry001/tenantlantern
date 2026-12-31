import { ACCOUNT_KINDS, accessObjects, appsToProtect, accessOf, type AccessStart, type AccessView as View, comparePeople, type Datasets, type GoesVerdict, groupGoes, type Lang, leaverPlan, mapPart, protectFirst, takeover, widestAccess } from '@lantern/core';
import { Button, buttonClass, cn, fieldClass, Notice, Panel, Pill } from '@lantern/ui';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { AccessMap } from './access-map';
import { AccountKindPicker } from './account-kind';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { NewColleagueView } from './new-colleague';
import { AppLeakView } from './app-leak-view';
import { REACH, Steps } from './plan-steps';
import { PlanTools } from './plan-tools';
import { PrintButton } from './print-button';
import { SigningIn } from './signing-in';

const TYPES: [AccessStart, string][] = [['user', 'People'], ['guest', 'Guests'], ['group', 'Teams and groups'], ['role', 'Roles'], ['app', 'Applications']];
const ASK: Record<AccessStart, string> = { user: 'What this person reaches', guest: 'What this guest reaches', group: 'Who reaches this', role: 'Who has this role', app: 'What this application reaches' };
const LIMIT = 50, MAX_ROWS = 5000;

export function AccessView({ lang, tenantId, canEdit, datasets, base, type, q, from, show, other, now, inactiveDays, inactiveSiteDays }: { inactiveSiteDays: number; lang: Lang; tenantId: string; canEdit: boolean; datasets: Datasets; now: Date; inactiveDays: number; base: string; type?: string; q?: string; from?: string; show?: string; other?: string }) {
  const all = accessObjects(datasets), view = from ? accessOf(datasets, from) : null, kind = TYPES.find(([k]) => k === type)?.[0] ?? view?.start.type ?? 'user';
  const isPerson = view?.start.type === 'user' || view?.start.type === 'guest', mode = isPerson && (show === 'leave' || show === 'compare' || show === 'taken' || show === 'signin' || (show === 'new' && view?.start.type === 'user')) ? show : view?.start.type === 'app' && show === 'leak' ? show : view?.start.type === 'group' && show === 'delete' ? show : undefined, comparing = mode === 'compare';
  const second = comparing && other !== from ? all.find((o) => o.id === other && (o.type === 'user' || o.type === 'guest')) : undefined, types = comparing ? TYPES.slice(0, 2) : TYPES;
  const url = (x: { type?: string; q?: string; from?: string; show?: string; with?: string }) => `${base}/graph?${new URLSearchParams(Object.entries({ view: 'access', ...x }).filter((e): e is [string, string] => !!e[1]))}`;
  const needle = (q ?? '').trim().toLowerCase(), found = all.filter((o) => o.type === kind && !(comparing && o.id === from) && (!needle || `${o.label} ${o.detail}`.toLowerCase().includes(needle)));
  const account = isPerson ? datasets.users.data?.find((u) => u.id === view.start.id.split(':')[1]) : undefined;
  const part = view && mapPart(view), known = new Set(all.map((o) => o.id));
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[19rem_minmax(0,1fr)]">
      <Panel title={comparing ? 'Compare with' : 'Start from'} bodyClass="p-2.5" className={cn('no-print self-start', view && !(comparing && !second) && 'max-xl:order-last')}>
        <nav aria-label="Kind of object" className="mb-2.5 flex flex-wrap gap-1">{types.map(([k, l]) => <Link key={k} href={url({ type: k, from: view?.start.id, show: mode, with: second?.id })} aria-current={k === kind ? 'true' : undefined} className={buttonClass(k === kind ? 'secondary' : 'ghost', 'h-7 px-2 text-xs')}>{l}</Link>)}</nav>
        <form action={`${base}/graph`} className="mb-2 flex gap-1.5"><input type="hidden" name="view" value="access" /><input type="hidden" name="type" value={kind} />{view && <input type="hidden" name="from" value={view.start.id} />}{mode && <input type="hidden" name="show" value={mode} />}{second && <input type="hidden" name="with" value={second.id} />}
          <label className="relative min-w-0 flex-1"><span className="sr-only">Search {TYPES.find(([k]) => k === kind)![1].toLowerCase()}</span><Search className="absolute top-2 left-2.5 size-4 text-ink-3" /><input key={`${kind}${q}`} type="search" name="q" defaultValue={q} placeholder="Search" className={cn(fieldClass, 'pl-8')} /></label><Button type="submit">Find</Button></form>
        <ul className="max-h-72 overflow-y-auto xl:max-h-[34rem]">{found.slice(0, LIMIT).map((o) => <li key={o.id}><Link href={comparing ? url({ type: kind, q, from, show: mode, with: o.id }) : url({ type: kind, q, from: o.id, show: o.type === 'user' || (o.type === 'guest' && mode !== 'new') ? (mode === 'leak' || mode === 'delete' ? undefined : mode) : o.type === 'group' && mode === 'delete' ? mode : o.type === 'app' && mode === 'leak' ? mode : undefined })} aria-current={o.id === (comparing ? second?.id : view?.start.id) ? 'true' : undefined} className={cn('block rounded-md px-2.5 py-1.5 text-sm hover:bg-hover', o.id === (comparing ? second?.id : view?.start.id) && 'bg-accent-soft')}><span className="block truncate font-medium">{o.label}</span><span className="block truncate text-xs text-ink-3">{o.detail}</span></Link></li>)}</ul>
        {!found.length && <p className="p-2 text-sm text-ink-2">Nothing matches.</p>}
        {found.length > LIMIT && <p className="px-2.5 pt-2 text-xs text-ink-3">Showing {LIMIT} of {found.length.toLocaleString('en-US')}. Search to narrow the list.</p>}
      </Panel>
      {view && part ? <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2 className="text-xl font-semibold">{view.start.label}</h2><p className="text-ink-2">{mode === 'leave' ? 'What to hand over and remove' : mode === 'taken' ? 'What someone could do with this account' : mode === 'delete' ? 'What stops if you delete it' : mode === 'leak' ? 'What someone could do with its secret' : mode === 'signin' ? 'What the policies do at sign-in' : mode === 'new' ? 'What a new colleague with the same job needs' : comparing ? (second ? `compared with ${second.label}` : 'Choose who to compare with') : ASK[view.start.type]}</p><Link href={url({ type: kind })} className="no-print ml-auto text-sm text-ink-2 hover:underline">Clear</Link></div>
        {(isPerson || mode === 'leak' || mode === 'delete') && <p className="hidden text-sm text-ink-2 print:block">{view.start.detail}. Based on the assessment from {now.toISOString().slice(0, 10)}.</p>}
        {isPerson && account && (canEdit ? <AccountKindPicker key={account.id} tenantId={tenantId} userId={account.id} kind={account.kind ?? ''} /> : account.kind && <p className="text-sm text-ink-2">Marked as: {ACCOUNT_KINDS[account.kind].label}</p>)}
        {isPerson && <nav aria-label="Questions about this person" className="no-print flex flex-wrap gap-1">{([[undefined, 'Access'], ['signin', 'Signing in'], ['new', 'New colleague'], ['leave', 'If they leave'], ['taken', 'If taken over'], ['compare', 'Compare']] as const).filter(([k]) => k !== 'new' || view.start.type === 'user').map(([k, l]) => <Link key={l} href={url({ from, show: k })} aria-current={mode === k ? 'true' : undefined} className={buttonClass(mode === k ? 'secondary' : 'ghost')}>{l}</Link>)}</nav>}
        {view.start.type === 'app' && <nav aria-label="Questions about this application" className="no-print flex flex-wrap gap-1">{([[undefined, 'Access'], ['leak', 'If it leaks']] as const).map(([k, l]) => <Link key={l} href={url({ from, show: k })} aria-current={mode === k ? 'true' : undefined} className={buttonClass(mode === k ? 'secondary' : 'ghost')}>{l}</Link>)}</nav>}
        {view.start.type === 'group' && datasets.groups.data?.some((g) => `group:${g.id}` === view.start.id) && <nav aria-label="Questions about this team or group" className="no-print flex flex-wrap gap-1">{([[undefined, 'Access'], ['delete', 'If you delete it']] as const).map(([k, l]) => <Link key={l} href={url({ from, show: k })} aria-current={mode === k ? 'true' : undefined} className={buttonClass(mode === k ? 'secondary' : 'ghost')}>{l}</Link>)}</nav>}
        {mode === 'delete' ? <Deleting datasets={datasets} id={view.start.id} url={url} now={now} settings={{ inactiveSiteDays, inactiveUserDays: inactiveDays }} lang={lang} /> : mode === 'leak' ? <AppLeakView datasets={datasets} id={view.start.id} url={url} base={base} now={now} days={inactiveDays} /> : mode === 'new' ? <NewColleagueView datasets={datasets} id={view.start.id} base={base} now={now} days={inactiveDays} lang={lang} /> : mode === 'signin' ? <SigningIn datasets={datasets} id={view.start.id} base={base} /> : mode === 'leave' ? <Leaving datasets={datasets} id={view.start.id} url={url} now={now} days={inactiveDays} /> : mode === 'taken' ? <Taken datasets={datasets} id={view.start.id} url={url} now={now} days={inactiveDays} base={base} /> : comparing ? (second ? <Compared datasets={datasets} a={view.start} b={second} url={url} known={known} /> : <p className="rounded-lg border bg-surface p-4 text-sm text-ink-2">Choose a second person in the list. You see what only one of them reaches, and what they share.</p>) : <>
        {view.gaps.length > 0 && <Notice tone="medium" title="This answer is not complete">{view.gaps.map((x) => <span key={x} className="block">{x}</span>)}</Notice>}
        {view.notes.length > 0 && <Notice title="Good to know">{view.notes.map((x) => <span key={x} className="block">{x}</span>)}</Notice>}
        {part.edges.length > 0 && <div className="overflow-hidden rounded-lg border bg-sunken">
          {part.hidden > 0 && <p className="border-b bg-surface px-3 py-2 text-sm text-ink-2">The map shows {part.nodes.length} of {view.nodes.length} objects. The list has all of them.</p>}
          <AccessMap key={view.start.id} nodes={part.nodes} edges={part.edges} start={view.start.id} links={Object.fromEntries(part.nodes.filter((n) => known.has(n.id)).map((n) => [n.id, url({ from: n.id })]))} />
        </div>}
        <DataTable key={`t${view.start.id}`} name="access" empty="Nothing matches these filters." columns={[{ key: 'name', label: 'Name' }, { key: 'type', label: 'Type', filter: true }, { key: 'access', label: 'Access', filter: true }, { key: 'how', label: 'Why', filter: true }]}
          rows={view.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: r.start && known.has(r.start) ? url({ from: r.start }) : undefined, sub: r.detail, cells: { name: r.name, type: r.type, access: r.access, how: r.how } }))} />
        </>}
      </div> : <Start datasets={datasets} url={url} missing={!!from} now={now} days={inactiveDays} />}
    </div>
  );
}

type Url = (x: { from?: string; show?: string; with?: string }) => string;
const Gaps = ({ gaps }: { gaps: string[] }) => gaps.length > 0 && <Notice tone="medium" title="This answer is not complete">{gaps.map((x) => <span key={x} className="block">{x}</span>)}</Notice>;

function Leaving({ datasets, id, url, now, days }: { datasets: Datasets; id: string; url: Url; now: Date; days: number }) {
  const p = leaverPlan(datasets, id)!;
  return <>
    <Gaps gaps={p.gaps} />
    {p.steps.length ? <Steps steps={p.steps} url={url} />
      : <p className="rounded-lg border bg-surface p-4 text-sm text-ink-2">Nothing to hand over in the collected data.</p>}
    <PlanTools datasets={datasets} id={id} kind="leave" now={now} days={days} />
    <Notice title="Check these yourself">Lantern does not read the mailbox, OneDrive files, Power Automate flows, owned applications, registered devices or roles that can be activated. It changes nothing in your tenant.</Notice>
  </>;
}
const VERDICT: Record<GoesVerdict, 'critical' | 'medium' | 'low' | 'good' | 'muted'> = { 'Stop first': 'critical', 'Still in use': 'medium', 'Ask first': 'low', 'Looks safe': 'good', 'Not known': 'muted' };
function Deleting({ datasets, id, url, now, settings, lang }: { datasets: Datasets; id: string; url: Url; now: Date; settings: { inactiveSiteDays: number; inactiveUserDays: number }; lang: Lang }) {
  const x = groupGoes(datasets, id, now, settings, lang); if (!x) return <Notice tone="medium">Members and activity are only read for Microsoft 365 groups and teams, so Lantern cannot say what stops.</Notice>;
  const pre = 'mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs';
  return <>
    <Gaps gaps={x.gaps} />
    <div className="rounded-lg border bg-surface p-4"><div className="flex flex-wrap items-center gap-2"><Pill tone={VERDICT[x.verdict]}>{x.verdict}</Pill><p className="font-medium">{x.summary}</p></div>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-5">{x.facts.map((f) => <div key={f.label}><dt className="text-sm text-ink-2">{f.label}</dt><dd className="font-semibold tabular-nums">{f.value ?? 'Not known'}</dd></div>)}</dl></div>
    {x.steps.length > 0 && <><div className="flex items-center justify-between gap-4 pt-2"><h3 className="text-base font-semibold">What to do, in this order</h3><PrintButton /></div><Steps steps={x.steps} url={url} />
      <Panel title="Message to the members" note="Fill in the date. Lantern sends nothing." className="no-print" action={<CodeActions code={x.message} filename={`closing-${x.id.slice(0, 8)}.txt`} />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Read the message</summary><pre tabIndex={0} role="region" aria-label="Message" className={`${pre} whitespace-pre-wrap`}>{x.message}</pre></details></Panel></>}
    {x.script && <Panel title="Script to archive the team" note="Everything can still be read. Run it with -WhatIf first. Lantern never runs it." className="no-print" action={<CodeActions code={x.script} filename={`archive-${x.id.slice(0, 8)}.ps1`} />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className={pre}>{x.script}</pre></details></Panel>}
    <Notice>There is no script to delete it. Do that by hand, one at a time, when the list is done. Lantern changes nothing in your tenant.</Notice>
  </>;
}
function Taken({ datasets, id, url, now, days, base }: { datasets: Datasets; id: string; url: Url; now: Date; days: number; base: string }) {
  const t = takeover(datasets, id, now, days)!;
  return <>
    <Gaps gaps={t.gaps} />
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-surface p-4"><Pill tone={t.reach === 'tenant' ? 'critical' : t.reach === 'wide' ? 'high' : 'muted'}>{REACH[t.reach]}</Pill><p className="font-medium">{t.summary}</p></div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title="What it reaches"><ul className="-my-2 divide-y text-sm">{t.can.map((x) => <li key={x.title} className="py-2">{x.start ? <Link href={url({ from: x.start })} className="inline-block py-0.5 font-medium hover:underline">{x.title}</Link> : <span className="font-medium">{x.title}</span>}{x.strong && <> <Pill tone="critical">Full control</Pill></>}<span className="block text-ink-2">{x.detail}</span></li>)}</ul></Panel>
      <Panel title="What makes it easier to take">{t.weak.length ? <ul className="-my-2 divide-y text-sm">{t.weak.map((x) => <li key={x.text} className="py-2">{x.text}</li>)}</ul> : <p className="text-sm text-ink-2">Lantern found no known weakness in the data it could read. That does not make the account safe.</p>}</Panel>
    </div>
    <h3 className="pt-2 text-base font-semibold">If it happens, in this order</h3>
    <Steps steps={t.steps} url={url} />
    <PlanTools datasets={datasets} id={id} kind="taken" now={now} days={days} />
    <p className="text-sm text-ink-2">Changes in roles, accounts, applications and policies are in the <Link href={`${base}/graph?view=changes`} className="text-accent underline">Changes view</Link>. Run a new assessment first.</p>
    <Notice>This shows what is possible, not what has happened. Lantern does not read Azure subscriptions, roles that can be activated, or which applications the person owns, so the reach can be greater. It changes nothing in your tenant.</Notice>
  </>;
}

function Compared({ datasets, a, b, url, known }: { datasets: Datasets; a: View['start']; b: View['start']; url: Url; known: Set<string> }) {
  const c = comparePeople(datasets, a.id, b.id)!, n = (d: string) => c.rows.filter((r) => r.difference === d).length, same = a.label === b.label, first = same ? a.detail : a.label, other = same ? b.detail : b.label;
  const say = { 'Only first': `Only ${first}`, 'Only second': `Only ${other}`, 'Different level': 'Different level', Same: 'Same' };
  return <>
    <Gaps gaps={c.gaps} />
    <p className="text-sm text-ink-2">{first} reaches {n('Only first')} that {other} does not. {other} reaches {n('Only second')} that {first} does not. They share {n('Same') + n('Different level')}. <Link href={url({ from: b.id, show: 'compare', with: a.id })} className="text-accent underline">Swap</Link></p>
    <DataTable key={`${a.id}${b.id}`} name="compare-access" empty="Neither of them reaches anything in the collected data." columns={[{ key: 'name', label: 'Name' }, { key: 'type', label: 'Type', filter: true }, { key: 'a', label: first }, { key: 'b', label: other }, { key: 'difference', label: 'Difference', filter: true }]}
      rows={c.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: r.start && known.has(r.start) ? url({ from: r.start }) : undefined, cells: { name: r.name, type: r.type, a: r.a, b: r.b, difference: say[r.difference] } }))} />
  </>;
}

function Start({ datasets, url, missing, now, days }: { datasets: Datasets; url: Url; missing: boolean; now: Date; days: number }) {
  const protect = protectFirst(datasets, now, days), apps = appsToProtect(datasets, now, days);
  const people = widestAccess(datasets), groups = datasets.groups.data ?? [], guests = [...groups].filter((g) => g.guestIds.length).sort((a, b) => b.guestIds.length - a.guestIds.length || a.displayName.localeCompare(b.displayName)).slice(0, 8);
  const line = 'flex items-baseline justify-between gap-3 py-2 hover:text-accent';
  return <div className="min-w-0 space-y-4">
    {missing && <Notice tone="medium">That object is not in the latest assessment.</Notice>}
    <p className="text-ink-2">Choose a person, a team, a role or an application. You see what it reaches, and why. When someone starts, open a colleague with the same job and choose New colleague.</p>
    <Panel title="Accounts to protect first" note="They reach far, and have a known weakness.">{protect === null ? <p className="text-sm text-ink-2">Roles or MFA could not be read, so Lantern cannot tell.</p> : protect.length ? <ul className="-my-2 divide-y text-sm">{protect.slice(0, 6).map((x) => <li key={x.id}><Link href={url({ from: x.id, show: 'taken' })} className="block py-2 hover:text-accent"><span className="flex flex-wrap items-center gap-2"><span className="font-medium">{x.label}</span><Pill tone={x.reach === 'tenant' ? 'critical' : 'high'}>{REACH[x.reach]}</Pill></span><span className="mt-0.5 block text-ink-2">{x.weak[0]}{x.weak.length > 1 && `. ${x.weak.length - 1} more`}</span></Link></li>)}{protect.length > 6 && <li className="py-2 text-ink-3">And {protect.length - 6} more.</li>}</ul> : <p className="text-sm text-ink-2">No active account with far reach has a weakness that Lantern looks for.</p>}</Panel>
    {apps && apps.length > 0 && <Panel title="Apps to protect first" note="They reach far without anyone signing in, and have a known weakness."><ul className="-my-2 divide-y text-sm">{apps.slice(0, 6).map((x) => <li key={x.id}><Link href={url({ from: x.id, show: 'leak' })} className="block py-2 hover:text-accent"><span className="flex flex-wrap items-center gap-2"><span className="font-medium">{x.label}</span><Pill tone={x.reach === 'tenant' ? 'critical' : 'high'}>{REACH[x.reach]}</Pill></span><span className="mt-0.5 block text-ink-2">{x.weak[0]}{x.weak.length > 1 && `. ${x.weak.length - 1} more`}</span></Link></li>)}{apps.length > 6 && <li className="py-2 text-ink-3">And {apps.length - 6} more.</li>}</ul></Panel>}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title="People in the most teams">{people.length ? <ul className="-my-2 divide-y text-sm">{people.map((x) => <li key={x.id}><Link href={url({ from: x.id })} className={line}><span className="font-medium">{x.label}{x.guest && <> <Pill>Guest</Pill></>}</span><span className="shrink-0 text-ink-2">{x.spaces} {x.spaces === 1 ? 'team' : 'teams'}{x.roles > 0 && `, ${x.roles} ${x.roles === 1 ? 'role' : 'roles'}`}</span></Link></li>)}</ul> : <p className="text-sm text-ink-2">No members are stored in this assessment. Run a new one.</p>}</Panel>
      <Panel title="Teams with the most guests">{guests.length ? <ul className="-my-2 divide-y text-sm">{guests.map((g) => <li key={g.id}><Link href={url({ from: `group:${g.id}` })} className={line}><span className="font-medium">{g.displayName}</span><span className="shrink-0 text-ink-2">{g.guestIds.length} {g.guestIds.length === 1 ? 'guest' : 'guests'}</span></Link></li>)}</ul> : <p className="text-sm text-ink-2">No team or group has guests in the collected data.</p>}</Panel>
    </div>
  </div>;
}
