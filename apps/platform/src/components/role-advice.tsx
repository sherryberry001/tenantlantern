import type { RoleReview } from '@lantern/core';
import { Notice, Panel } from '@lantern/ui';
import { CodeActions } from './code-actions';

const DOCS = 'https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/best-practices';
const people = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`;
/** What to do about the administrators, above the table that has the advice for each of them. */
export function RoleAdvicePanel({ review: r }: { review: RoleReview }) {
  const c = r.count, lines = [
    c['Remove now'] && `${people(c['Remove now'])} cannot use the role. Remove it now.`, c['Ask first'] && `${people(c['Ask first'])} to ask about. Unused, from outside, or not a person.`,
    c['Smaller role'] && `${people(c['Smaller role'])} may not need Global Administrator.`, c['Own admin account'] && `${people(c['Own admin account'])} probably ${c['Own admin account'] === 1 ? 'uses' : 'use'} the same account for daily work. With a separate one, a bad link in a mail does not reach the role.`,
  ].filter(Boolean);
  if (!r.rows.length) return null;
  return <Panel className="mb-4" title="Who should keep the role" note={`${people(r.rows.length)} with a powerful role, ${r.globals} of them Global ${r.globals === 1 ? 'Administrator' : 'Administrators'}. Microsoft recommends fewer than five of those.`} action={r.script ? <CodeActions code={r.script} filename="remove-dead-roles.ps1" /> : undefined}>
    {r.gaps.length > 0 && <div className="mb-3"><Notice tone="medium" title="This list is not complete">{r.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice></div>}
    {lines.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{lines.map((l) => <li key={String(l)}>{l}</li>)}</ul> : <p className="text-sm">Nothing stands out.</p>}
    {r.script && <details className="mt-3 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show the script for {r.scripted === 1 ? '1 account' : `${r.scripted} accounts`} that cannot sign in</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{r.script}</pre></details>}
    <p className="mt-3 border-t pt-3 text-sm text-ink-2">The table has the advice for each person.{r.script && ' Run the script with -WhatIf first. Lantern never runs it.'} Lantern only sees some of what an administrator does, so ask before a role goes. <a href={DOCS} target="_blank" rel="noreferrer" className="text-accent underline">Guidance from Microsoft</a></p>
  </Panel>;
}
