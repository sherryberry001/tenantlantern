import type { EmergencyAccess } from '@lantern/core';
import { Notice, Panel, Pill } from '@lantern/ui';
import Link from 'next/link';
import { CodeActions } from './code-actions';

const TONE = { Ready: 'good', 'Nearly ready': 'medium', 'Not ready': 'high' } as const, SHOWN = 6;
const DOCS = 'https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/security-emergency-access';
export function EmergencyView({ access: e, base }: { access: EmergencyAccess | null; base: string }) {
  if (!e) return <div className="mb-4"><Notice tone="medium" title="Emergency accounts could not be checked">Lantern needs users, roles and Conditional Access policies for that.</Notice></div>;
  const lead = !e.accounts.length ? 'No Global Administrator looks like an emergency account. If you have one, open it and mark it.' : !e.ready ? 'None of these is ready to get you back in.' : e.ready === 1 ? 'One account can get you back in. Microsoft recommends two.' : `${e.ready} accounts can get you back in.`;
  return <Panel className="mb-4" title="If everyone else is locked out" note="A wrong policy, a lost domain or a broken sync can stop every administrator at once. An emergency account is the way back." action={e.query ? <CodeActions code={e.query} filename="emergency-accounts.kql" /> : undefined}>
    <p className="font-medium">{lead}</p>
    {e.accounts.length > 0 && <ul className="mt-2 divide-y border-t">{e.accounts.slice(0, SHOWN).map((a) => <li key={a.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="min-w-0"><Link href={`${base}/graph?${new URLSearchParams({ view: 'access', from: `user:${a.id}` })}`} className="font-medium hover:underline">{a.name}</Link><p className="truncate text-xs text-ink-3">{a.email}</p><p className="text-xs text-ink-2">{a.why}</p><Pill tone={TONE[a.state]} className="mt-1">{a.state}</Pill></div>
      {a.must.length + a.should.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{a.must.map((m) => <li key={m} className="font-medium">{m}.</li>)}{a.should.map((m) => <li key={m} className="text-ink-2">{m}.</li>)}</ul> : <p className="text-sm text-ink-2">Nothing is missing.</p>}
    </li>)}</ul>}
    {e.accounts.length > SHOWN && <p className="border-t pt-2 text-sm text-ink-3">And {e.accounts.length - SHOWN} more.</p>}
    {e.gaps.map((g) => <p key={g} className="mt-2 text-sm text-ink-2">{g}</p>)}
    <p className="mt-3 border-t pt-3 text-sm text-ink-2">{e.marked ? `Only the accounts you have marked are listed.${e.others > 0 ? ` You have ${e.others} more Global ${e.others === 1 ? 'Administrator' : 'Administrators'}.` : ''}` : `Lantern guesses here. Open an account and mark it as an emergency account, and only those are listed. If one of these is not for emergencies, do not make it an exception. Remove the role instead.${e.others > 0 ? ` ${e.others} more Global ${e.others === 1 ? 'Administrator does' : 'Administrators do'} not look like emergency accounts.` : ''}`}{e.query && ' The file is a query for an alert in Azure Monitor, so that you hear about every sign-in.'} <a href={DOCS} target="_blank" rel="noreferrer" className="text-accent underline">Guidance from Microsoft</a></p>
  </Panel>;
}
