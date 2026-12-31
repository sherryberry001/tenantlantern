import type { Secrets } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000, SHOWN = 6, some = (xs: string[]) => `${xs.slice(0, 5).join(', ')}${xs.length > 5 ? ` and ${xs.length - 5} more` : ''}`;
export function SecretsView({ secrets: s, base, warn }: { secrets: Secrets | null; base: string; warn: number }) {
  if (!s) return <Empty icon={KeyRound} title="Applications could not be read">Lantern needs them to know when secrets and certificates run out.</Empty>;
  const soon = s.count.Renew + s.count['Switch over'], check = s.count['Check now'];
  const ask = (a: (typeof s.asks)[number]) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-64"><Link href={`${base}/graph?${new URLSearchParams({ view: 'access', from: `user:${a.id}` })}`} className="font-medium hover:underline">{a.name}</Link><p className="text-sm text-ink-2">{some(a.apps)}</p></div><CodeActions code={a.message} filename={`app-secrets-${a.id.slice(0, 8)}.txt`} /></li>;
  return <div className="space-y-4">
    {s.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{s.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{s.rows.length ? `${s.rows.length.toLocaleString('en-US')} secrets and certificates in ${s.apps.toLocaleString('en-US')} ${s.apps === 1 ? 'app' : 'apps'}. ${soon ? `${soon} ${soon === 1 ? 'runs' : 'run'} out within ${warn} days in ${soon === 1 ? 'an app' : 'apps'} that may be in use.` : `None runs out within ${warn} days in an app that may be in use.`}${check ? ` ${check} ${check === 1 ? 'has' : 'have'} run out, and may have stopped something.` : ''}` : 'No app has a secret or a certificate.'}</p>
    {(s.asks.length > 0 || s.alone.length > 0) && <Panel title="Who to ask" note="One owner of each app that needs someone soon. Lantern sends nothing.">
      {s.asks.length > 0 && <ul className="-my-3 divide-y">{s.asks.slice(0, SHOWN).map(ask)}</ul>}
      {s.asks.length > SHOWN && <details className="mt-3 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show {s.asks.length - SHOWN} more</summary><ul className="divide-y">{s.asks.slice(SHOWN).map(ask)}</ul></details>}
      {s.alone.length > 0 && <p className={s.asks.length ? 'mt-3 border-t pt-2 text-sm text-ink-2' : 'text-sm text-ink-2'}>No active owner is known for {some(s.alone)}. Look in the sign-in log for the address it signs in from.</p>}
    </Panel>}
    <DataTable name="secrets" empty={s.rows.length ? 'Nothing matches these filters.' : 'No app has a secret or a certificate.'} columns={[{ key: 'name', label: 'Application' }, { key: 'advice', label: 'Advice', kind: 'pill', filter: true, tones: { Renew: 'critical', 'Check now': 'critical', 'Switch over': 'high', 'Ask which is used': 'medium', 'Looks unused': 'medium', 'Let it run out': 'low', Remove: 'low', Fine: 'good' } }, { key: 'why', label: 'Why', wide: true }, { key: 'ends', label: 'Runs out', kind: 'date' }, { key: 'days', label: 'Days left', kind: 'number', hideOnMobile: true }, { key: 'last', label: 'App last used', kind: 'date', hideOnMobile: true }, { key: 'owners', label: 'Active owners', hideOnMobile: true }]}
      rows={s.rows.slice(0, MAX_ROWS).map((r) => ({ id: `${r.app}:${r.id}`, sub: r.type, cells: { name: r.appName, advice: r.advice, why: r.why, ends: day(r.ends), days: r.days, last: day(r.last), owners: r.owners.join(', ') || null } }))} />
    {s.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    {s.script && <Panel title="Remove what has run out" note={`${s.scripted} ${s.scripted === 1 ? 'secret that does' : 'secrets that do'} not work any more. The script checks each date again, and skips any that still work.`} action={<CodeActions code={s.script} filename="remove-expired-secrets.ps1" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{s.script}</pre></details>
      <p className="mt-2 text-sm text-ink-2">Run it with -WhatIf first. Lantern never runs it.{s.certificates > 0 && ` ${s.certificates} ${s.certificates === 1 ? 'certificate has' : 'certificates have'} also run out. Remove ${s.certificates === 1 ? 'it' : 'them'} by hand, under Certificates and secrets for the app.`}</p>
    </Panel>}
    <Notice title="How Lantern knows">The secrets can never be read, only their dates. Microsoft tells when an app last signed in, not with which secret, and the date can be from a sign-in that failed. Some apps only run once a year. Certificates for single sign-on are kept in another place and are not in this list.</Notice>
  </div>;
}
