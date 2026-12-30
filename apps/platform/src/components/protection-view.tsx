import type { SignInProtection } from '@lantern/core';
import { buttonClass, Empty, Notice, Panel } from '@lantern/ui';
import { FlaskConical, ShieldQuestion } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000, SHOWN = 8;
const people = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'account' : 'accounts'}`;
export function ProtectionView({ protection: p, base }: { protection: SignInProtection | null; base: string }) {
  if (!p) return <Empty icon={ShieldQuestion} title="This could not be worked out">Lantern needs both users and Conditional Access policies to know who is protected.</Empty>;
  const change = p.exceptions ? ['clean-exceptions', 'What if the exceptions go'] : ['mfa-everyone', 'What if everyone needs MFA'];
  return <div className="space-y-4">
    <p className="text-ink-2">{p.count.Protected.toLocaleString('en-US')} of {people(p.rows.length)} that can sign in always need more than a password.{p.count['Not known'] > 0 && ` For ${people(p.count['Not known'])} it is not known.`}{p.unregistered > 0 && ` ${p.unregistered.toLocaleString('en-US')} of the protected accounts ${p.unregistered === 1 ? 'has' : 'have'} not registered MFA yet, so whoever has the password can be first to do it.`}</p>
    {p.holes.length > 0 && <Panel title="Where the holes are" note="Close the reason, and everyone behind it is covered." action={<Link href={`${base}/what-if?change=${change[0]}`} className={buttonClass()}><FlaskConical />{change[1]}</Link>}>
      <ul className="-my-1 divide-y">{p.holes.slice(0, SHOWN).map((h) => <li key={h.why} className="flex items-baseline justify-between gap-4 py-2"><span className="min-w-0">{h.why}</span><span className="shrink-0 text-right text-sm text-ink-2">{people(h.people)}{h.admins > 0 && <span className="block font-medium text-ink">{h.admins} with an admin role</span>}</span></li>)}</ul>
      {p.holes.length > SHOWN && <p className="mt-2 text-sm text-ink-3">And {p.holes.length - SHOWN} more reasons in the table.</p>}
    </Panel>}
    <DataTable name="sign-in-protection" columns={[{ key: 'name', label: 'Account' }, { key: 'protection', label: 'Protection', kind: 'pill', filter: true, tones: { 'Not protected': 'high', Partly: 'medium', Protected: 'good' } }, { key: 'why', label: 'Why', wide: true }, { key: 'mfa', label: 'MFA registered', kind: 'pill', filter: true, tones: { Yes: 'good', No: 'high' }, hideOnMobile: true }, { key: 'roles', label: 'Admin roles', kind: 'tags', hideOnMobile: true }, { key: 'last', label: 'Last sign-in', kind: 'date', hideOnMobile: true }]}
      rows={p.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: `${base}/graph?${new URLSearchParams({ view: 'access', from: r.start, show: 'signin' })}`, sub: r.email, cells: { name: r.name, protection: r.protection, why: r.why, mfa: r.mfa === null ? 'Not known' : r.mfa ? 'Yes' : 'No', roles: r.roles, last: r.last === undefined ? 'Not readable' : day(r.last) } }))} />
    {p.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    <Notice>Protected means that an enforced policy for every app asks for MFA or a managed device, or blocks sign-in. Lantern reads one policy at a time, so two policies that cover each other&apos;s holes show as partly. It cannot see roles that are only eligible, or MFA that is turned on per user in the old way. An emergency account should be an exception, with a strong method and an alert when it is used.</Notice>
  </div>;
}
