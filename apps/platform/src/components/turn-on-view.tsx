import type { TurnOn, TurnOnVerdict } from '@lantern/core';
import { Notice, Panel, Pill } from '@lantern/ui';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { Steps } from './plan-steps';
import { PrintButton } from './print-button';

const MAX_ROWS = 5000, pre = 'mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs';
const TONE: Record<TurnOnVerdict, 'critical' | 'high' | 'medium' | 'good' | 'muted'> = { 'Could lock you out': 'critical', 'Check people first': 'high', 'Read the log first': 'medium', 'Looks ready': 'good', 'Not known': 'muted' };

/** On the Policies tab: every policy that is not on, and what stands in the way. */
export const TurnOnList = ({ policies, base }: { policies: TurnOn[]; base: string }) => <div className="mb-4"><Panel title="Before you turn it on" note="Policies that are off or only report, and who they would stop. The closest to ready first.">
  <ul className="-my-2 divide-y">{policies.map((t) => <li key={t.id} aria-label={t.name} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5"><span className="min-w-0 flex-1 basis-72"><Link href={`${base}/identity?view=access&policy=${encodeURIComponent(t.id)}`} className="inline-block py-0.5 font-medium hover:underline">{t.name}</Link><span className="block text-sm text-ink-2">{t.state === 'Off' ? 'It is off.' : 'It only reports.'} {t.summary}</span></span><Pill tone={TONE[t.verdict]}>{t.verdict}</Pill></li>)}</ul>
</Panel></div>;

export function TurnOnView({ policy: t, does, base }: { policy: TurnOn; does: string | null; base: string }) {
  const url = (x: { from?: string }) => `${base}/graph?${new URLSearchParams({ view: 'access', from: x.from ?? '', show: 'signin' })}`, c = t.count;
  return <div className="space-y-4">
    <Link href={`${base}/identity?view=access`} className="no-print inline-block py-1 text-sm text-accent underline">All policies</Link>
    <h2 className="text-xl font-semibold">Before you turn on: {t.name}</h2>
    {t.gaps.length > 0 && <Notice tone="medium" title="This answer is not complete">{t.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <div className="rounded-lg border bg-surface p-4"><div className="flex flex-wrap items-center gap-2"><Pill tone={TONE[t.verdict]}>{t.verdict}</Pill><p className="font-medium">{t.summary}</p></div>{does && <p className="mt-2 text-sm text-ink-2">{does}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-5">{(Object.keys(c) as (keyof typeof c)[]).map((k) => <div key={k}><dt className="text-sm text-ink-2">{k}</dt><dd className="text-xl font-semibold tabular-nums">{c[k].toLocaleString('en-US')}</dd></div>)}</dl></div>
    {t.only && <Notice title="It does not apply to every sign-in">Only {t.only}. The people below are affected when that happens.</Notice>}
    <h3 className="pt-2 text-base font-semibold">What to do, in this order</h3>
    <Steps steps={t.steps} url={url} />
    <Panel title="Checklist" note="Print it, or paste it in a ticket." className="no-print" bodyClass="p-0" action={<div className="flex flex-wrap gap-2"><PrintButton /><CodeActions code={t.text} filename="before-you-turn-it-on.txt" /></div>} />
    {t.message && <Panel title="Message to those who have to register MFA" note="With the addresses. Lantern sends nothing." className="no-print" action={<CodeActions code={t.message} filename="mfa-register.txt" />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Read the message</summary><pre tabIndex={0} role="region" aria-label="Message" className={`${pre} whitespace-pre-wrap`}>{t.message}</pre></details></Panel>}
    {t.query && <Panel title="Who it would have stopped" note="A query for Azure Monitor. Works in report-only mode, if sign-ins are sent to a workspace." className="no-print" action={<CodeActions code={t.query} filename="report-only.kql" />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Show the query</summary><pre tabIndex={0} role="region" aria-label="Query" className={pre}>{t.query}</pre></details></Panel>}
    {t.blocked ? <Notice tone="medium" title="No script for this policy">{t.blocked}</Notice> : t.script && <Panel title={t.state === 'Off' ? 'Script to let it only report' : 'Script to turn it on'} note="It changes the state and nothing else, and -Undo puts it back. Run it with -WhatIf first. Lantern never runs it." className="no-print" action={<CodeActions code={t.script} filename={t.state === 'Off' ? 'report-only.ps1' : 'turn-on-policy.ps1'} />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className={pre}>{t.script}</pre></details></Panel>}
    <h3 className="pt-2 text-base font-semibold">Everyone it reaches</h3>
    {t.out.length > 0 && <p className="text-sm text-ink-2">Left out by an exception: {t.out.slice(0, 6).join(', ')}{t.out.length > 6 && ` and ${t.out.length - 6} more`}.</p>}
    <DataTable name="turn-on" columns={[{ key: 'name', label: 'Account' }, { key: 'level', label: 'What happens', kind: 'pill', filter: true, tones: { Stopped: 'high', 'Has to act': 'medium', 'Can pass': 'good', 'Nothing new': 'good' } }, { key: 'why', label: 'Why', wide: true, filter: true }, { key: 'type', label: 'Type', filter: true, hideOnMobile: true }, { key: 'admin', label: 'Admin role', filter: true, hideOnMobile: true }, { key: 'used', label: 'In use', filter: true, hideOnMobile: true }]}
      rows={t.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: url({ from: r.start }), sub: r.email, cells: { name: r.name, level: r.level, why: r.why, type: r.guest ? 'Guest' : 'Person', admin: r.admin ? 'Yes' : 'No', used: r.quiet ? 'No' : 'Yes' } }))} />
    {t.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    <Notice>This is worked out from accounts, roles, groups and registered MFA methods in the latest assessment. Lantern does not read devices or the sign-in log, so old programs, scanners and scripts are not seen here. Accounts that nobody uses are in the table, but do not count in the advice. Lantern changes nothing in your tenant.</Notice>
  </div>;
}
