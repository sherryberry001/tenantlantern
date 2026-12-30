import type { AppReview } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { AppWindow } from 'lucide-react';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000;
export function AppReviewView({ review: r, base, inactiveDays }: { review: AppReview | null; base: string; inactiveDays: number }) {
  if (!r) return <Empty icon={AppWindow} title="Applications could not be read">Lantern needs them to know what each app can reach.</Empty>;
  return <div className="space-y-4">
    <p className="text-ink-2">{r.rows.length} of {r.total.toLocaleString('en-US')} apps from others than Microsoft can reach a lot. The safest to remove come first.</p>
    {r.start && <Panel title="Where to start" note={`${r.start.apps} ${r.start.apps === 1 ? 'app looks' : 'apps look'} unused, and Lantern found nothing to settle first. The script turns off sign-in and deletes nothing.`} action={<CodeActions code={r.start.script} filename="turn-off-unused-apps.ps1" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{r.start.script}</pre></details>
      <p className="mt-2 text-sm text-ink-2">Some apps only run once a year, so ask before you use it. Remove the lines you want to keep, and run it with -WhatIf first. Lantern never runs it.</p>
    </Panel>}
    <DataTable name="app-review" empty={r.rows.length ? 'Nothing matches these filters.' : 'No app has broad permissions.'} columns={[{ key: 'name', label: 'Application' }, { key: 'verdict', label: 'Use', kind: 'pill', filter: true, tones: { 'Looks unused': 'high', 'Turned off': 'low', 'Partly used': 'medium', 'In use': 'good' } }, { key: 'reach', label: 'Can', kind: 'tags' }, { key: 'next', label: 'What to do', wide: true }, { key: 'last', label: 'Last sign-in', kind: 'date', hideOnMobile: true }, { key: 'credential', label: 'Secret or certificate', filter: true, hideOnMobile: true }]}
      rows={r.rows.slice(0, MAX_ROWS).map((x) => ({ id: x.id, href: `${base}/graph?${new URLSearchParams({ view: 'access', from: `app:${x.id}` })}`, sub: x.publisher ?? undefined, cells: { name: x.name, verdict: x.verdict, reach: x.reach, next: x.next, last: day(x.last), credential: x.credential } }))} />
    <Notice>Unused means no recorded sign-in for {inactiveDays} days. The dates come from a Microsoft beta report, and a date can be from a sign-in that failed. Lantern looks at permissions for Microsoft Graph, Exchange and SharePoint, and at consent given for the whole organisation. Limits set in Exchange for single apps are not visible here. Not visible means that the secret is held by the supplier, or that Azure handles it.</Notice>
  </div>;
}
