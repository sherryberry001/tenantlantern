'use client';
import { cn, Mono } from '@guardian/ui';
import { useState } from 'react';
import type { example } from '@/lib/example';

/** Every combination is calculated by the engine at build time. This only looks up the answer. */
export function ChainDemo({ x }: { x: ReturnType<typeof example> }) {
  const [on, setOn] = useState<string[]>([]), out = x.outcomes[x.fixes.map((f) => f.id).filter((id) => on.includes(id)).join('+')];
  return (
    <div className="grid overflow-hidden rounded-xl border bg-surface lg:grid-cols-2">
      <div className="p-6 sm:p-8"><p className="text-sm text-ink-3">{x.tenant}, a fictional company</p><h3 className="mt-1 text-xl font-semibold">{x.title}</h3><p className="mt-2 text-ink-2">{x.why}</p>
        <dl className="mt-5 divide-y border-y text-sm">{x.evidence.map((e) => <div key={e.label} className="grid grid-cols-2 gap-3 py-2"><dt className="text-ink-2">{e.label}<span className="block text-xs text-ink-3">{e.source}</span></dt><dd className="font-medium">{e.value}</dd></div>)}</dl></div>
      <div className="border-t bg-sunken p-6 sm:p-8 lg:border-t-0 lg:border-l">
        <fieldset><legend className="mb-3 font-semibold">What if you fix this?</legend><div className="space-y-2">{x.fixes.map((f) => <label key={f.id} className={cn('flex cursor-pointer gap-3 rounded-lg border bg-surface p-3 text-sm', on.includes(f.id) && 'border-good')}><input type="checkbox" checked={on.includes(f.id)} onChange={(e) => setOn(e.target.checked ? [...on, f.id] : on.filter((i) => i !== f.id))} className="mt-1 size-4 accent-accent-fill" /><span><span className="font-medium">{f.action}</span> <Mono className="whitespace-nowrap">{f.id}</Mono></span></label>)}</div></fieldset>
        <div className="mt-6" aria-live="polite">{out ? <><p className="flex items-baseline gap-2"><span className="text-4xl font-semibold tabular-nums">{out.total}</span><span className="text-ink-2">priority</span></p><ul className="mt-2 space-y-1 text-sm text-ink-2">{out.factors.map((f) => <li key={f.reason} className="flex gap-2"><span className="w-8 text-right font-medium text-ink tabular-nums">+{f.points}</span>{f.reason}</li>)}</ul></> : <><p className="text-2xl font-semibold text-good">Chain broken</p><p className="mt-1 text-sm text-ink-2">Fewer than two weaknesses meet here now, so the combined risk is gone. What remains is an ordinary finding.</p></>}</div>
      </div>
    </div>
  );
}
