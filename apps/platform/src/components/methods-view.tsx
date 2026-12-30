import type { SignInMethods } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000, NAMES = 6;
const people = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`;
export function MethodsView({ methods: m, base }: { methods: SignInMethods | null; base: string }) {
  if (!m) return <Empty icon={KeyRound} title="This could not be read">Lantern needs users and the MFA report from Microsoft. The report needs Entra ID P1.</Empty>;
  const c = m.count, all = m.rows.length - m.marked, href = (id: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from: `user:${id}`, show: 'signin' })}`;
  return <div className="space-y-4">
    <p className="text-ink-2">{c['No MFA'].toLocaleString('en-US')} of {people(all)} {c['No MFA'] === 1 ? 'has' : 'have'} no MFA method.{c['Phone only'] > 0 && ` If you turn off text messages and calls today, ${people(c['Phone only'])} ${c['Phone only'] === 1 ? 'has' : 'have'} no other way to do MFA.`}{m.admins.all > 0 && ` ${m.admins.proof} of ${m.admins.all} administrators ${m.admins.proof === 1 ? 'has' : 'have'} a method that cannot be tricked out of them.`}</p>
    {m.gaps.length > 0 && <Notice tone="medium" title="This is not complete">{m.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    {m.asks.length > 0 && <Panel title="Who to ask for what" note="A message for each group, with the addresses. Lantern sends nothing.">
      <ul className="-my-3 divide-y">{m.asks.map((a) => <li key={a.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-72"><p className="font-medium">{a.title}: {people(a.people.length)}</p><p className="text-sm text-ink-2">{a.why}</p><p className="text-sm text-ink-3">{a.people.slice(0, NAMES).map((p, i) => <span key={p.id}>{i > 0 && ', '}<Link href={href(p.id)} className="underline">{p.name}</Link></span>)}{a.people.length > NAMES && ` and ${a.people.length - NAMES} more`}</p></div><CodeActions code={a.message} filename={`mfa-${a.key}.txt`} /></li>)}</ul>
      {m.idle > 0 && <p className="mt-3 border-t pt-2 text-sm text-ink-3">{people(m.idle)} without MFA {m.idle === 1 ? 'has' : 'have'} not signed in for a long time, and {m.idle === 1 ? 'is' : 'are'} not in the messages. Ask first if the {m.idle === 1 ? 'account is' : 'accounts are'} needed.</p>}
    </Panel>}
    <DataTable name="mfa-methods" columns={[{ key: 'name', label: 'Person' }, { key: 'level', label: 'Level', kind: 'pill', filter: true, tones: { 'No MFA': 'high', 'Not allowed': 'high', 'Phone only': 'medium', 'Phishing-resistant': 'good' } }, { key: 'next', label: 'Next step', filter: true, wide: true }, { key: 'methods', label: 'Methods', kind: 'tags', filter: true, hideOnMobile: true }, { key: 'roles', label: 'Admin roles', kind: 'tags', hideOnMobile: true }, { key: 'last', label: 'Last sign-in', kind: 'date', hideOnMobile: true }]}
      rows={m.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: href(r.id), sub: r.email, cells: { name: r.name, level: r.level, next: r.next, methods: r.methods, roles: r.roles, last: r.last === undefined ? 'Not readable' : day(r.last) } }))} />
    {m.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    <Notice>The levels come from the report about registered methods, which can be a day behind. Having a method does not mean that a policy asks for it. See Not protected for that. Guests are not listed, since they normally do MFA at home.</Notice>
  </div>;
}
