import { type Datasets, ownerReview, reviewMessage, reviewOverview, type ReviewSpace } from '@lantern/core';
import { buttonClass, cn, Empty, Notice, Panel, Pill } from '@lantern/ui';
import { ClipboardCheck, Download } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { PrintButton } from './print-button';
import { ReviewAnswers } from './review-answers';

const MAX_ROWS = 5000, MAX_PEOPLE = 200;
const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const Gaps = ({ gaps }: { gaps: string[] }) => gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>;

export function ReviewView({ datasets, base, tenantId, owner, now, inactiveDays }: { datasets: Datasets; base: string; tenantId: string; owner?: string; now: Date; inactiveDays: number }) {
  const access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`, review = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'reviews', from })}`;
  const r = owner ? ownerReview(datasets, owner, now, inactiveDays) : null;
  if (r) {
    const people = r.spaces.reduce((n, s) => n + s.people.length, 0), check = r.spaces.reduce((n, s) => n + s.toCheck, 0), date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    return <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0"><Link href={`${base}/graph?view=reviews`} className="no-print inline-block py-1 text-sm text-ink-2 hover:underline">All owners</Link><h2 className="text-xl font-semibold">Access review for {r.owner.name}</h2><p className="text-ink-2">{count(r.spaces.length, 'team or group', 'teams and groups')}, {count(people, 'membership', 'memberships')}, {check} worth a question. Access on {date}.</p></div>
        <div className="no-print flex flex-wrap gap-2"><PrintButton /><a href={`/api/t/${tenantId}/access-review?${new URLSearchParams({ owner: r.owner.id })}`} className={buttonClass('primary')}><Download />Download Excel list</a></div>
      </div>
      <Gaps gaps={r.gaps} />
      <Panel title="Message to the owner" note="Send it together with the list. Lantern sends nothing." className="no-print" action={<CodeActions code={reviewMessage(r, date)} filename="message.txt" />}><p className="text-sm whitespace-pre-line text-ink-2">{reviewMessage(r, date).trim()}</p></Panel>
      <ReviewAnswers key={r.owner.id} review={r} />
      {r.spaces.map((s) => <Space key={s.id} s={s} href={access(s.id)} access={access} />)}
      <Notice>A person without a remark can still have access they do not need. Only the owner knows. Groups that fill themselves by a rule are changed in the rule, not here.</Notice>
    </div>;
  }
  const o = reviewOverview(datasets, now, inactiveDays);
  if (!o) return <Empty icon={ClipboardCheck} title="Users or groups could not be read">Lantern needs both to know who can review what.</Empty>;
  return <div className="space-y-4">
    {owner && <Notice tone="medium">That person owns nothing in the latest assessment, or cannot sign in.</Notice>}
    <Gaps gaps={o.gaps} />
    {o.unowned.length > 0 && <Panel title="Nobody to ask" note="These have no owner who can sign in. Choose an owner first.">
      <ul className="-my-1 grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">{o.unowned.slice(0, 12).map((g) => <li key={g.id} className="flex min-w-0 items-baseline justify-between gap-3 py-1"><Link href={access(g.id)} className="min-w-0 truncate py-0.5 font-medium hover:underline">{g.name}</Link><span className="shrink-0 text-ink-2">{count(g.people, 'member', 'members')}</span></li>)}</ul>
      {o.unowned.length > 12 && <p className="mt-2 text-sm text-ink-3">And {o.unowned.length - 12} more.</p>}
    </Panel>}
    <DataTable name="access-review-owners" empty="Nothing matches these filters." columns={[{ key: 'name', label: 'Owner' }, { key: 'check', label: 'Worth a question', kind: 'number' }, { key: 'type', label: 'Type', filter: true, hideOnMobile: true }, { key: 'spaces', label: 'Teams and groups', kind: 'number', hideOnMobile: true }, { key: 'people', label: 'People', kind: 'number', hideOnMobile: true }]}
      rows={o.owners.slice(0, MAX_ROWS).map((x) => ({ id: x.id, href: review(x.id), sub: x.email, cells: { name: x.name, type: x.guest ? 'Guest' : 'Person', spaces: x.spaces, people: x.people, check: x.toCheck } }))} />
    <Notice>Worth a question means a guest, an account that is turned off, or someone who has not signed in for {inactiveDays} days. It counts memberships, so a person in two teams counts twice.</Notice>
  </div>;
}

/** The answer boxes are only on paper. On screen the owner answers in the Excel list. */
function Space({ s, href, access }: { s: ReviewSpace; href: string; access: (id: string) => string }) {
  const box = <td className="hidden px-3 py-2 print:table-cell"><span className="inline-block size-4 border border-ink" /></td>, head = 'px-3 py-2 font-medium first:pl-4';
  return <Panel title={<Link href={href} className="hover:underline">{s.name}</Link>} note={`${s.type}, ${s.people.length} besides the owner${s.public ? '. Public, so everyone in the organisation can open it' : ''}`} action={s.toCheck > 0 && <Pill tone="medium">{s.toCheck} worth a question</Pill>} bodyClass="p-0">
    {s.people.length ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`People in ${s.name}`}><table className="w-full text-left text-sm">
      <thead><tr className="border-b text-ink-2"><th scope="col" className={head}>Name</th><th scope="col" className={head}>Access</th><th scope="col" className={head}>Worth a question</th><th scope="col" className={cn(head, 'hidden print:table-cell')}>Keep</th><th scope="col" className={cn(head, 'hidden print:table-cell')}>Remove</th></tr></thead>
      <tbody>{s.people.slice(0, MAX_PEOPLE).map((p) => <tr key={p.id} className="break-inside-avoid border-b align-top last:border-0"><td className="px-3 py-2 pl-4">{p.start ? <Link href={access(p.start)} className="font-medium hover:underline">{p.name}</Link> : <span className="font-medium">{p.name}</span>}<span className="block text-xs break-all text-ink-3">{p.email}</span></td><td className="px-3 py-2">{p.access}</td><td className="px-3 py-2">{p.check.length ? p.check.map((c) => <span key={c} className="block">{c}</span>) : <span className="text-ink-3">No remark</span>}</td>{box}{box}</tr>)}</tbody>
    </table>{s.people.length > MAX_PEOPLE && <p className="border-t p-3 text-sm text-ink-2">Showing {MAX_PEOPLE} of {s.people.length.toLocaleString('en-US')}. The downloaded list has everyone.</p>}</div> : <p className="p-4 text-sm text-ink-2">No one besides the owner.</p>}
  </Panel>;
}
