import { ALIKE_ADVICE, type AlikeSet, type LookAlikes } from '@lantern/core';
import { Empty, Notice, Panel, Pill } from '@lantern/ui';
import { Copy } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { day } from './shared';

const ASKS = 6, SETS = 10, MOST = 200;
/** Teams that look like the same thing twice, side by side. */
export function AlikeView({ alike: a, base }: { alike: LookAlikes | null; base: string }) {
  if (!a) return <Empty icon={Copy} title="Teams and groups could not be read">Lantern needs the groups in Microsoft 365. Check the permissions, then run a new assessment.</Empty>;
  const access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`;
  const ask = (x: (typeof a.asks)[number]) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-64"><Link href={access(`user:${x.id}`)} className="font-medium hover:underline">{x.name}</Link><p className="text-sm text-ink-2">{x.teams.slice(0, 3).join('. ')}{x.teams.length > 3 && `. And ${x.teams.length - 3} more`}</p></div><CodeActions code={x.message} filename={`look-alikes-${x.id.slice(0, 8)}.txt`} /></li>;
  const card = (s: AlikeSet) => <li key={s.id} aria-label={s.teams[0]!.name} className="rounded-lg border bg-surface p-4">
    <div className="flex flex-wrap items-center gap-2"><Pill tone={ALIKE_ADVICE[s.advice].tone}>{s.advice}</Pill><span className="text-sm text-ink-3">{s.alike}</span></div>
    <p className="mt-2 text-sm text-ink-2">{s.why}. {ALIKE_ADVICE[s.advice].next}</p>
    <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{s.teams.map((t) => <li key={t.id} className="min-w-0 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2"><Link href={access(`group:${t.id}`)} className="min-w-0 py-0.5 font-medium break-words hover:underline">{t.name}</Link>{t.keep && <Pill tone="good">Keep this one</Pill>}</div>
      <p className="text-ink-3">{t.type}, {t.open ? 'open to everyone here' : 'only for members'}</p>
      <dl className="mt-2 space-y-1">{[['Last used', t.last === undefined ? 'Not known' : t.last ? day(t.last) : 'No activity recorded'], ['Files', t.files === null ? 'Not known' : t.files.toLocaleString('en-US')], ['Members', `${t.members.toLocaleString('en-US')}${t.guests ? `, ${t.guests} from outside` : ''}`], ['Active owners', t.owners.length ? `${t.owners.slice(0, 2).join(', ')}${t.owners.length > 2 ? ` and ${t.owners.length - 2} more` : ''}` : 'None found'], ...(t.uses.length ? [['Used by', t.uses.join(', ')]] : [])].map(([k, x]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-ink-2">{k}</dt><dd className="min-w-0 text-right break-words">{x}</dd></div>)}</dl>
    </li>)}</ul></li>;
  return <div className="space-y-4">
    {a.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{a.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{a.sets.length ? `${a.teams.toLocaleString('en-US')} teams and groups look like something you already have, in ${a.sets.length.toLocaleString('en-US')} ${a.sets.length === 1 ? 'set' : 'sets'}. People save in the wrong place, and Copilot can answer from the old copy.` : 'Lantern found no teams or groups that look alike.'}</p>
    {a.asks.length > 0 && <Panel title="Who to ask" note="One owner for each set. Lantern sends nothing."><ul className="-my-3 divide-y">{a.asks.slice(0, ASKS).map(ask)}</ul>{a.asks.length > ASKS && <details className="mt-3 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show {a.asks.length - ASKS} more</summary><ul className="divide-y">{a.asks.slice(ASKS).map(ask)}</ul></details>}</Panel>}
    {a.sets.length > 0 && <ul className="space-y-4">{a.sets.slice(0, SETS).map(card)}</ul>}
    {a.sets.length > SETS && <details><summary className="cursor-pointer py-1 text-sm font-medium">Show {Math.min(a.sets.length, MOST) - SETS} more sets</summary><ul className="mt-2 space-y-4">{a.sets.slice(SETS, MOST).map(card)}</ul>{a.sets.length > MOST && <p className="mt-2 text-sm text-ink-3">And {a.sets.length - MOST} more that are not shown.</p>}</details>}
    <Notice title="Before you close one">Microsoft 365 has no button that joins two teams. Move the files first, and tell the members where to go. Chats and channels stay behind. Lantern compares names, members and activity, never the files, so two teams can look alike and still be needed.</Notice>
  </div>;
}
