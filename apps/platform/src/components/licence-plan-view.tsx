import { type LicenceNeed, type LicencePlan } from '@lantern/core';
import { Button, cn, fieldClass, Notice, Panel } from '@lantern/ui';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000, are = (c: number) => (c === 1 ? 'is' : 'are');
const FROM: Record<LicenceNeed['steps'][number]['from'], (c: number) => string> = {
  unassigned: (c) => `${c} ${are(c)} bought and not assigned. Use ${c === 1 ? 'it' : 'them'} first.`,
  now: (c) => `${c} can be taken back now, with the script below.`,
  later: (c) => `${c} can be taken back from accounts that are turned off, when the mailbox and files are saved.`,
};
/** Answers one question: does anything have to be bought? */
function Answer({ need: x, money }: { need: LicenceNeed; money: (n: number) => string }) {
  return <div role="status" className="mt-4 border-t pt-4"><p className="font-semibold">{x.buy === 0 ? 'You do not need to buy any.' : x.buy === x.need + x.short ? `Buy ${x.buy}. None can be reused.` : `Buy ${x.buy}, not ${x.need + x.short}.`}{x.saved ? ` That saves ${money(x.saved)} each month, compared with buying them all.` : ''}</p>
    {(x.steps.length > 0 || x.short > 0 || x.ask > 0) && <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-2">{x.short > 0 && <li>{x.short} more {are(x.short)} assigned than bought, so {x.short === 1 ? 'that one is' : 'those are'} counted too.</li>}{x.steps.map((s) => <li key={s.from}>{FROM[s.from](s.count)}</li>)}{x.ask > 0 && <li>Before you buy, ask about the accounts in the list that nobody has signed in with. {x.ask === 1 ? 'One' : `Up to ${x.ask}`} of them could be enough to buy fewer.</li>}</ol>}
  </div>;
}
export function LicencePlanView({ plan: p, need, asked, currency }: { plan: LicencePlan; need: LicenceNeed | null; asked: { sku: string; count: string }; currency: string }) {
  const money = (x: number) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(x); } catch { return `${Math.round(x)} ${currency}`; } };
  const wrong = asked.count !== '' && !need;
  return <div className="mt-4 space-y-4">
    {p.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{p.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    {p.stock.length > 0 && <Panel title="Before you buy more" note="Somebody new is starting? See if a licence can be reused.">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="block w-28 text-xs text-ink-2">How many<input name="need" type="number" min={1} max={100000} required defaultValue={asked.count || '1'} className={cn(fieldClass, 'mt-1 block')} /></label>
        <label className="block min-w-52 flex-1 text-xs text-ink-2 sm:max-w-80">Product<select name="product" defaultValue={asked.sku} className={cn(fieldClass, 'mt-1 block')}>{p.stock.map((s) => <option key={s.sku} value={s.sku}>{s.product}</option>)}</select></label>
        <Button type="submit">Check</Button>
      </form>
      {need && <Answer need={need} money={money} />}
      {wrong && <p role="status" className="mt-3 text-sm text-ink-2">Write a whole number from 1 and choose a product.</p>}
    </Panel>}
    <section><h2 className="mb-2 text-sm font-semibold">Licences that may not be needed</h2><DataTable name="licence-plan" empty={p.rows.length ? 'Nothing matches these filters.' : 'Every assigned licence is with somebody who signs in.'} columns={[{ key: 'name', label: 'Account' }, { key: 'product', label: 'Licence', filter: true }, { key: 'advice', label: 'Advice', kind: 'pill', filter: true, tones: { 'Free now': 'high', 'Paid twice': 'high', 'Save first': 'medium', 'Ask first': 'low' } }, { key: 'why', label: 'Why', wide: true }, { key: 'last', label: 'Last sign-in', kind: 'date', hideOnMobile: true }]}
      rows={p.rows.slice(0, MAX_ROWS).map((r) => ({ id: `${r.user}:${r.sku}`, sub: r.email, cells: { name: r.name, product: r.product, advice: r.advice, why: r.why, last: r.last === undefined ? 'Not readable' : day(r.last) } }))} /></section>
    {p.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    {p.script && <Panel title="Take them back" note={`${p.scripted} ${p.scripted === 1 ? 'licence' : 'licences'} marked Free now or Paid twice. The script checks each account again.`} action={<CodeActions code={p.script} filename="take-back-licences.ps1" />}>
      <details><summary className="cursor-pointer py-1 text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script" className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{p.script}</pre></details>
      <p className="mt-2 text-sm text-ink-2">Licences that come from a group are left alone, since the group has to be changed. Run it with -WhatIf first. Lantern never runs it.</p>
    </Panel>}
    <Notice title="Before you take a licence back">Without a licence, a mailbox and the files in OneDrive are deleted after a while. Make the mailbox a shared one, or give the files to somebody, before you remove it. A shared mailbox can still need a licence if it is large, has an archive or is on hold. Lantern does not read that. You pay for the same number until you lower it in the subscription.</Notice>
  </div>;
}
