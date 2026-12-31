import { SAME_ADVICE, type SameAccount, type SamePeople } from '@lantern/core';
import { Empty, Notice, Panel, Pill } from '@lantern/ui';
import { UsersRound } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from './data-table';

const SHOW = 12, MAX = 5000, TONES = Object.fromEntries(Object.entries(SAME_ADVICE).map(([k, x]) => [k, x.tone]));
/** People with more than one account, guessed from names and addresses. */
export function SamePeopleView({ people, base }: { people: SamePeople | null; base: string }) {
  if (!people) return <Empty icon={UsersRound} title="Accounts could not be read">Lantern compares names and addresses to see who has more than one account.</Empty>;
  const first = people.rows.filter((r) => SAME_ADVICE[r.advice].tone === 'high'), reach = (a: SameAccount, show?: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from: a.start, ...(show && { show }) })}`;
  return <div className="space-y-4">
    {people.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{people.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    {first.length > 0 && <Panel title="Look at these first" note="An account that is easy to forget, or a role in the wrong place."><ul className="-my-3 divide-y text-sm">{first.slice(0, SHOW).map((r) => <li key={r.id} aria-label={r.name} className="py-3">
      <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{r.name}</span><Pill tone={SAME_ADVICE[r.advice].tone}>{r.advice}</Pill>{r.byAddress && <Pill tone="muted">Matched by address</Pill>}</p>
      <p className="mt-0.5">{r.why}</p><p className="text-ink-2">{SAME_ADVICE[r.advice].next}</p>
      <ul className="mt-1.5 space-y-1">{r.accounts.map((a) => <li key={a.id} className="flex flex-wrap items-baseline gap-x-3"><Link href={reach(a)} className="min-w-0 py-0.5 break-all text-accent hover:underline">{a.email}</Link><span className="text-ink-2">{[a.type, a.state, a.roles.join(', '), a.teams !== null && `${a.teams} ${a.teams === 1 ? 'team or group' : 'teams and groups'}`].filter(Boolean).join(', ')}</span></li>)}</ul>
      {r.advice === 'Still open' && <p className="mt-1"><Link href={reach(r.look, 'leave')} aria-label={`What to remove for ${r.look.email}`} className="inline-block py-0.5 text-accent hover:underline">What to remove</Link></p>}
    </li>)}</ul>{first.length > SHOW && <p className="mt-3 border-t pt-3 text-sm text-ink-3">And {first.length - SHOW} more in the list below.</p>}</Panel>}
    <DataTable name="several-accounts" empty="Nobody seems to have more than one account." columns={[{ key: 'name', label: 'Person' }, { key: 'advice', label: 'Advice', kind: 'pill', filter: true, tones: TONES }, { key: 'why', label: 'Why', wide: true }, { key: 'accounts', label: 'Accounts', kind: 'tags' }]}
      rows={people.rows.slice(0, MAX).map((r) => ({ id: r.id, href: reach(r.look), sub: r.look.email, cells: { name: r.name, advice: r.advice, why: r.why, accounts: r.accounts.map((a) => `${a.type}: ${a.state.toLowerCase()}`) } }))} />
    <Notice>This is a guess from names and addresses. Two people can have the same name, and one person can have accounts with different names. Ask before you close anything. Accounts that someone has marked, as shared for example, are left out.</Notice>
  </div>;
}
