import { type Datasets, type Lang, newColleague, type NewAdvice, newSummary } from '@lantern/core';
import { Notice, Panel, Pill } from '@lantern/ui';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { PrintButton } from './print-button';

const PARTS: [NewAdvice, string, string][] = [['Give', 'Add to these', 'Most similar colleagues are in them, or most of the organisation.'], ['Ask the owner', 'Ask the owner first', 'The name or the label points to something sensitive, or few similar colleagues are in it.'], ['Do not copy', 'Do not copy', 'Roles and exceptions belong to one person. They should never come along with a job.']];
/** What a new person needs for the same job, starting from someone who has it. */
export function NewColleagueView({ datasets, id, base, now, days, lang }: { datasets: Datasets; id: string; base: string; now: Date; days: number; lang: Lang }) {
  const c = newColleague(datasets, id.slice(id.indexOf(':') + 1), now, days, lang), to = (start: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from: start })}`;
  if (!c) return <Notice title="Choose someone else">Start from a colleague with the same job. A guest, or an account that is marked as something other than a person, is not a good start. Lantern also needs users and groups.</Notice>;
  return <>
    {c.gaps.length > 0 && <Notice tone="medium" title="This answer is not complete">{c.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <div className="rounded-lg border bg-surface p-4"><p className="font-medium">{newSummary(c)}</p>
      <p className="mt-1 text-sm text-ink-2">{c.peers.length ? <>Compared with colleagues in nearly the same teams: {c.peers.map((p, i) => <span key={p.start}>{i > 0 && ', '}<Link href={to(p.start)} className="text-accent underline">{p.name}</Link></span>)}.</> : 'No two colleagues are in nearly the same teams, so there is nobody to compare with. That is why more is left to ask about.'}</p>
      {c.licences.length > 0 && <p className="mt-1 text-sm text-ink-2">Licences on this account: {c.licences.join(', ')}.</p>}</div>
    {PARTS.map(([advice, title, note]) => { const rows = c.rows.filter((r) => r.advice === advice); return rows.length > 0 && <Panel key={advice} title={title} note={note} action={<Pill tone={advice === 'Give' ? 'good' : advice === 'Do not copy' ? 'high' : 'medium'}>{rows.length}</Pill>}>
      <ul className="-my-2 divide-y text-sm">{rows.map((r) => <li key={r.id} className="py-2">{r.start ? <Link href={to(r.start)} className="inline-block py-0.5 font-medium hover:underline">{r.name}</Link> : <span className="font-medium">{r.name}</span>}<span className="block text-ink-2">{r.why}.</span>{advice === 'Ask the owner' && <span className="block text-ink-3">{r.owners.length ? `Owner: ${r.owners.slice(0, 3).join(', ')}${r.owners.length > 3 ? ` and ${r.owners.length - 3} more` : ''}` : 'No active owner to ask'}</span>}</li>)}</ul>
    </Panel>; })}
    {c.asks.length > 0 && <Panel title="Messages to the owners" note="Fill in the name. Lantern sends nothing." className="no-print"><ul className="-my-2 divide-y">{c.asks.map((a) => <li key={a.id} className="py-2"><details><summary className="cursor-pointer py-1 text-sm"><span className="font-medium">{a.name}</span> <span className="text-ink-2">{a.teams.join(', ')}</span></summary><div className="mt-2 rounded-md border p-3"><p className="mb-2 text-sm break-all text-ink-3">To: {a.email}</p><p lang={lang} className="mb-3 text-sm whitespace-pre-line">{a.message.trim()}</p><CodeActions code={a.message} filename="message.txt" /></div></details></li>)}</ul></Panel>}
    <Panel title="Checklist" note="Print it, or paste it in a ticket." className="no-print" bodyClass="p-0" action={<div className="flex flex-wrap gap-2"><PrintButton /><CodeActions code={c.text} filename="checklist-new-colleague.txt" /></div>} />
    {c.blocked ? <div className="no-print"><Notice tone="medium" title="No script this time">{c.blocked}</Notice></div> : c.script && <Panel title="Script to review" note="It asks for the address of the new account. Run it with -WhatIf first. Lantern never runs it." className="no-print" action={<CodeActions code={c.script} filename="add-new-colleague.ps1" />}>
      <p className="text-sm text-ink-2">It adds the new account as a member of the groups under Add to these. The ones to ask about are in the script too, but turned off with a # until the owner has said yes. It gives no roles, no ownership and no licences.</p>
      <details className="mt-3"><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{c.script}</pre></details>
    </Panel>}
    <Notice title="Check these yourself">Lantern does not see shared mailboxes, files that were shared one by one, other systems, or groups that only give licences or apps. A group can also lie inside another group that gives more. It changes nothing in your tenant.</Notice>
  </>;
}
