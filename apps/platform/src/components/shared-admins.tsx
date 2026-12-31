import { LOG_DAYS, type SharedAdmins } from '@lantern/core';
import { Notice, Panel, Pill } from '@lantern/ui';
import Link from 'next/link';

const times = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'entry' : 'entries'}`;
/** Administrators where the log cannot say who did it, what they are used for and how to replace them. */
export function SharedAdminsPanel({ shared, base }: { shared: SharedAdmins; base: string }) {
  if (!shared.rows.length) return null;
  return <Panel className="mb-4" title="Who is behind the account?" note="Administrators whose name is not a person, or that are marked as shared. If several people use one, nobody can see who did what.">
    {shared.gaps.length > 0 && <div className="mb-3"><Notice tone="medium" title="This list is not complete">{shared.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice></div>}
    <ul className="-my-3 divide-y text-sm">{shared.rows.map((r) => <li key={r.id} aria-label={r.name} className="py-3">
      <p className="flex flex-wrap items-center gap-2"><Link href={`${base}/graph?${new URLSearchParams({ view: 'access', from: r.start })}`} className="font-medium hover:underline">{r.name}</Link><Pill tone={r.marked ? 'medium' : 'muted'}>{r.marked ? 'Marked as shared' : 'Guessed from the name'}</Pill></p>
      <p className="break-words text-ink-2">{r.email}. {r.roles.join(', ')}</p>
      <p className="mt-1">{r.changes === null ? 'What it has been used for is not known.' : r.changes === 0 ? `No admin changes that Lantern looks for in the last ${LOG_DAYS} days.` : `${times(r.changes)} in the audit log in the last ${LOG_DAYS} days, without a person's name.`}</p>
      {r.used.length > 0 && <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-2">{r.used.map((u) => <li key={u.what}>{u.what}, {times(u.count)}. Smallest role for it: {u.role}</li>)}</ul>}
    </li>)}</ul>
    <details className="mt-3 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">How to replace a shared account</summary><ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
      <li>Ask who knows the password, and what they use the account for. Look for scripts and systems that sign in with it too.</li>
      <li>Give each person an admin account of their own, with a passkey and only the roles they need. The list above is a start, but it only has the changes that Lantern looks for.</li>
      <li>Change the password and end all sessions. Watch for a week or two whether anything stops.</li>
      <li>Take away the roles, and turn off the account. Make sure that someone else is Global Administrator first.</li>
    </ol></details>
    <p className="mt-3 border-t pt-3 text-sm text-ink-3">Only one person uses it? Rename it, so that the log says who. Is it an emergency account or used by a system? Open it and say so, and it is no longer listed here.</p>
  </Panel>;
}
