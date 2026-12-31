import type { LeaverStep } from '@lantern/core';
import { Pill } from '@lantern/ui';
import Link from 'next/link';

type Url = (x: { from?: string }) => string;
/** Only on paper. */
const BOX = <span className="mr-2 hidden size-3.5 border border-ink align-[-2px] print:inline-block" />;
const Items = ({ items, url }: { items: { name: string; start: string | null; detail?: string }[]; url: Url }) => <ul className="mt-1.5 grid gap-x-6 text-sm sm:grid-cols-2">{items.map((x, i) => <li key={i} className="min-w-0 py-1">{BOX}{x.start ? <Link href={url({ from: x.start })} className="inline-block py-0.5 font-medium hover:underline">{x.name}</Link> : <span className="font-medium">{x.name}</span>}{x.detail && <span className="text-ink-3"> {x.detail}</span>}</li>)}</ul>;

const SHOW = 8;
export const REACH = { tenant: 'Whole tenant', wide: 'Far reach', own: 'Own access' } as const;
export const Steps = ({ steps, url }: { steps: LeaverStep[]; url: Url }) => <ol className="divide-y rounded-lg border bg-surface">{steps.map((s, i) => <li key={s.title} className="flex break-inside-avoid gap-3 p-4">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted-soft text-xs font-medium">{i + 1}</span>
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{BOX}{s.title}</h3>{s.urgent && <Pill tone="high">First</Pill>}</div><p className="mt-0.5 text-sm text-ink-2">{s.why}</p>
        {s.items.length > 0 && <Items items={s.items.slice(0, SHOW)} url={url} />}{s.items.length > SHOW && <details className="no-print mt-1 text-sm"><summary className="cursor-pointer text-accent">Show {s.items.length - SHOW} more</summary><Items items={s.items.slice(SHOW)} url={url} /></details>}{s.items.length > SHOW && <div className="hidden print:block"><Items items={s.items.slice(SHOW)} url={url} /></div>}</div></li>)}</ol>;
