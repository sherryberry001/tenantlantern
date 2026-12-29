import { accountPlan, type Datasets, type PlanKind } from '@lantern/core';
import { Notice, Panel } from '@lantern/ui';
import { CodeActions } from './code-actions';
import { PrintButton } from './print-button';

/** The plan as a checklist to print or paste in a ticket, and a script for the parts a script can do. */
export function PlanTools({ datasets, id, kind, now, days }: { datasets: Datasets; id: string; kind: PlanKind; now: Date; days: number }) {
  const p = accountPlan(datasets, id, kind, now, days); if (!p) return null;
  const list = (items: string[]) => <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-2">{items.map((x) => <li key={x}>{x}</li>)}</ul>;
  return <>
    <Panel title="Checklist" note="Print it, or paste it in a ticket." className="no-print" bodyClass="p-0" action={<div className="flex flex-wrap gap-2"><PrintButton /><CodeActions code={p.text} filename={kind === 'leave' ? 'checklist-leaver.txt' : 'checklist-takeover.txt'} /></div>} />
    {p.blocked ? <div className="no-print"><Notice tone="medium" title="No script for this account">{p.blocked}</Notice></div> : p.script && <Panel title="Script to review" note="Run it with -WhatIf first. Lantern never runs it." className="no-print" action={<CodeActions code={p.script} filename={kind === 'leave' ? 'close-account-leaver.ps1' : 'close-account-takeover.ps1'} />}>
      <div className="grid gap-4 sm:grid-cols-2"><div><h3 className="text-sm font-medium">What it does</h3>{list(p.does)}</div><div><h3 className="text-sm font-medium">What you do by hand</h3>{list(p.byHand)}</div></div>
      <details className="mt-3"><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{p.script}</pre></details>
    </Panel>}
    <p className="hidden pt-6 text-sm print:block">Done by: ______________________ Date: ______________</p>
  </>;
}
