import { appLeak, type Datasets } from '@lantern/core';
import { Notice, Panel, Pill } from '@lantern/ui';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { REACH, Steps } from './plan-steps';
import { PrintButton } from './print-button';
import { when } from './shared';

const SHOWN = 12, pre = 'mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs';
const list = (items: string[]) => <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-2">{items.map((x) => <li key={x}>{x}</li>)}</ul>;
/** A leaked secret needs no password and no MFA, so the first hour matters more than for a person. */
export function AppLeakView({ datasets, id, url, base, now, days }: { datasets: Datasets; id: string; url: (x: { from?: string }) => string; base: string; now: Date; days: number }) {
  const l = appLeak(datasets, id, now, days); if (!l) return <Notice tone="medium">Lantern cannot answer this for the application.</Notice>;
  return <>
    {l.gaps.length > 0 && <Notice tone="medium" title="This answer is not complete">{l.gaps.map((x) => <span key={x} className="block">{x}</span>)}</Notice>}
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-surface p-4"><Pill tone={l.reach === 'tenant' ? 'critical' : l.reach === 'wide' ? 'high' : 'muted'}>{l.reach === 'own' ? 'Limited reach' : REACH[l.reach]}</Pill><p className="font-medium">{l.summary}</p></div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title="What the secret opens">{l.can.length ? <ul className="-my-2 divide-y text-sm">{l.can.map((x) => <li key={x.title} className="py-2">{x.start ? <Link href={url({ from: x.start })} className="inline-block py-0.5 font-medium hover:underline">{x.title}</Link> : <span className="font-medium break-words">{x.title}</span>}{x.strong && <> <Pill tone="critical">Full control</Pill></>}<span className="block text-ink-2">{x.detail}</span></li>)}</ul> : <p className="text-sm text-ink-2">Nothing that Lantern can see.</p>}</Panel>
      <div className="space-y-4"><Panel title="What makes it worse">{l.weak.length ? <ul className="-my-2 divide-y text-sm">{l.weak.map((x) => <li key={x.text} className="py-2">{x.text}</li>)}</ul> : <p className="text-sm text-ink-2">Lantern found no known weakness in the data it could read. That does not make the app safe.</p>}</Panel>
        <Panel title="What stops if you turn it off"><p className="text-sm text-ink-2">{l.stops}</p></Panel></div>
    </div>
    <h3 className="pt-2 text-base font-semibold">If it happens, in this order</h3>
    <Steps steps={l.steps} url={url} />
    <Panel title="Checklist" note="Print it, or paste it in a ticket." className="no-print" bodyClass="p-0" action={<div className="flex flex-wrap gap-2"><PrintButton /><CodeActions code={l.text} filename="checklist-app-leak.txt" /></div>} />
    {l.blocked ? <div className="no-print"><Notice tone="medium" title="No script for this app">{l.blocked}</Notice></div> : l.script && <Panel title="Script to review" note="Run it with -WhatIf first. Lantern never runs it." className="no-print" action={<CodeActions code={l.script} filename="close-leaked-app.ps1" />}>
      <div className="grid gap-4 sm:grid-cols-2"><div><h3 className="text-sm font-medium">What it does</h3>{list(l.does)}</div><div><h3 className="text-sm font-medium">What you do by hand</h3>{list(l.byHand)}</div></div>
      <details className="mt-3"><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className={pre}>{l.script}</pre></details>
    </Panel>}
    {l.query && <Panel title="Which secret was used, and from where" note="A query for Azure Monitor. Works if service principal sign-ins are sent to a workspace." className="no-print" action={<CodeActions code={l.query} filename="app-sign-ins.kql" />}><details><summary className="cursor-pointer py-1 text-sm font-medium">Show the query</summary><pre tabIndex={0} role="region" aria-label="Query" className={pre}>{l.query}</pre></details></Panel>}
    <Panel title="In the audit log" note="Changes to the app and by the app, from the latest assessment. At most 29 days back.">{l.log.length ? <ul className="-my-2 divide-y text-sm">{l.log.slice(0, SHOWN).map((e, i) => <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"><span><span className="font-medium">{e.what}</span> <span className="text-ink-2">{e.by}</span></span><span className="text-ink-3">{when(e.at)}</span></li>)}{l.log.length > SHOWN && <li className="py-2 text-ink-3">And {l.log.length - SHOWN} more.</li>}</ul> : <p className="text-sm text-ink-2">Nothing in the events that Lantern reads. A new assessment can show more.</p>}</Panel>
    <p className="text-sm text-ink-2">New administrators, permissions and secrets are in the <Link href={`${base}/graph?view=changes`} className="text-accent underline">Changes view</Link>. Run a new assessment first.</p>
    <Notice>This shows what is possible, not what has happened. Lantern reads permissions for Microsoft Graph, Exchange and SharePoint, but not access to Azure subscriptions or other APIs, so the reach can be greater. Exchange can limit an app to some mailboxes, and that is not visible here. Lantern changes nothing in your tenant.</Notice>
  </>;
}
