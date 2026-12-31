import { PRETEND_NEXT, type PretendKind, type Pretenders } from '@lantern/core';
import { Empty, Notice, Panel } from '@lantern/ui';
import { VenetianMask } from 'lucide-react';
import { DataTable } from './data-table';
import { day } from './shared';

const MAX_ROWS = 5000;
export function PretendersView({ pretenders: p, base }: { pretenders: Pretenders | null; base: string }) {
  if (!p) return <Empty icon={VenetianMask} title="This could not be read">Lantern needs users or apps to look for this.</Empty>;
  const kinds = [...new Set(p.rows.map((r) => r.kind))].map((k: PretendKind) => ({ k, count: p.rows.filter((r) => r.kind === k).length }));
  return <div className="space-y-4">
    {p.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{p.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <p className="text-ink-2">{p.rows.length ? `${p.rows.length.toLocaleString('en-US')} ${p.rows.length === 1 ? 'account or app' : 'accounts and apps'} that could be taken for something else.${p.count.High ? ` Ask about ${p.count.High === 1 ? 'the one' : `the ${p.count.High}`} marked high first.` : ''} Each one is a question, not proof of anything.` : 'Lantern found no guest or app that could easily be taken for something else.'}</p>
    {kinds.length > 0 && <Panel title="What to do"><dl className="-my-2 divide-y">{kinds.map(({ k, count }) => <div key={k} className="grid gap-x-6 py-2.5 sm:grid-cols-[16rem_1fr]"><dt className="font-medium">{k} <span className="font-normal text-ink-3">{count}</span></dt><dd className="text-ink-2">{PRETEND_NEXT[k]}</dd></div>)}</dl></Panel>}
    <DataTable name="not-what-it-seems" empty={p.rows.length ? 'Nothing matches these filters.' : 'Nothing found.'} columns={[{ key: 'name', label: 'Name' }, { key: 'level', label: 'Priority', kind: 'pill', filter: true, tones: { High: 'high', Medium: 'medium', Low: 'low' } }, { key: 'why', label: 'Why', wide: true }, { key: 'kind', label: 'Kind', filter: true }, { key: 'reaches', label: 'Reaches', kind: 'tags' }, { key: 'last', label: 'Last sign-in', kind: 'date', hideOnMobile: true }]}
      rows={p.rows.slice(0, MAX_ROWS).map((r) => ({ id: r.id, href: `${base}/graph?${new URLSearchParams({ view: 'access', from: r.start })}`, sub: r.sub, cells: { name: r.name, level: r.level, why: `${r.why}.`, kind: r.kind, reaches: r.reaches, last: r.last === undefined ? 'Not readable' : day(r.last) } }))} />
    {p.rows.length > MAX_ROWS && <p className="text-sm text-ink-3">Showing the first {MAX_ROWS.toLocaleString('en-US')}.</p>}
    <Notice>Lantern compares names, domains and application IDs, and looks nothing up on the internet. The list of programs that attackers have used is short and only has those that several public sources name, so an app that is not marked is not cleared. Many of the programs are also used in good faith.</Notice>
  </div>;
}
