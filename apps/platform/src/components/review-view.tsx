import { type Datasets, type Lang, MAX_LISTS, ownerReview, ownersToAsk, REVIEW_STATES, reviewMessage, reviewOverview, type ReviewRecord, reviewReminder, reviewScript, type ReviewSpace, type ReviewState, reviewStatus } from '@lantern/core';
import { buttonClass, cn, Empty, Notice, Panel, Pill } from '@lantern/ui';
import { ClipboardCheck, Download } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';
import { DataTable } from './data-table';
import { MessageLanguage } from './message-language';
import { PrintButton } from './print-button';
import { ReviewAnswers } from './review-answers';
import { ReviewProgress } from './review-progress';
import { ReviewTogether } from './review-together';

const MAX_ROWS = 5000, MAX_PEOPLE = 200;
const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const TONES = Object.fromEntries(Object.values(REVIEW_STATES).map((s) => [s.label, s.tone])), long = (d: Date | string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const Gaps = ({ gaps }: { gaps: string[] }) => gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>;

export function ReviewView({ datasets, base, tenantId, owner, now, inactiveDays, records, canEdit, lang }: { lang: Lang; records: ReviewRecord[]; canEdit: boolean; datasets: Datasets; base: string; tenantId: string; owner?: string; now: Date; inactiveDays: number }) {
  const access = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from })}`, review = (from: string) => `${base}/graph?${new URLSearchParams({ view: 'reviews', from })}`;
  const today = new Date().toISOString().slice(0, 10), record = new Map(records.map((x) => [x.owner, x])), status = (id: string) => reviewStatus(datasets, now, record.get(id), today);
  const r = owner ? ownerReview(datasets, owner, now, inactiveDays) : null;
  if (r) {
    const people = r.spaces.reduce((n, s) => n + s.people.length, 0), check = r.spaces.reduce((n, s) => n + s.toCheck, 0), date = long(now), mine = record.get(r.owner.id), s = status(r.owner.id), late = s.state === 'late' && mine, script = mine && ['to_remove', 'still_there'].includes(s.state) ? reviewScript(datasets, mine) : null, message = late ? reviewReminder(mine, lang) : reviewMessage(r, now, lang), dates = [mine?.sentAt && `Sent ${long(mine.sentAt)}`, mine?.dueDate && !mine.answeredAt && `answer by ${long(mine.dueDate)}`, mine?.answeredAt && `answered ${long(mine.answeredAt)}`].filter(Boolean).join(', ');
    return <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0"><Link href={`${base}/graph?view=reviews`} className="no-print inline-block py-1 text-sm text-ink-2 hover:underline">All owners</Link><h2 className="text-xl font-semibold">Access review for {r.owner.name}</h2><p className="text-ink-2">{count(r.spaces.length, 'team or group', 'teams and groups')}, {count(people, 'membership', 'memberships')}, {check} worth a question. Access on {date}.</p></div>
        <div className="no-print flex flex-wrap items-center gap-2"><MessageLanguage tenantId={tenantId} lang={lang} canEdit={canEdit} /><PrintButton /><a href={`/api/t/${tenantId}/access-review?${new URLSearchParams({ owner: r.owner.id })}`} className={buttonClass('primary')}><Download />Download Excel list</a></div>
      </div>
      <Gaps gaps={r.gaps} />
      <Panel title="Progress" className="no-print" action={<Pill tone={REVIEW_STATES[s.state].tone}>{REVIEW_STATES[s.state].label}</Pill>}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div className="min-w-0"><p>{s.text}</p>{dates && <p className="text-sm text-ink-2">{dates.charAt(0).toUpperCase() + dates.slice(1)}.</p>}</div>{canEdit && <ReviewProgress key={`${s.state}${mine?.dueDate}`} tenantId={tenantId} owner={r.owner.id} state={s.state} suggested={(s.state === 'waiting' && mine?.dueDate) || new Date(Date.parse(today) + 14 * 86_400_000).toISOString().slice(0, 10)} />}</div>
        {s.left.length > 0 && <ul className="mt-3 divide-y border-t text-sm">{s.left.slice(0, 20).map((x) => <li key={x.key} className="py-1.5"><Link href={access(`group:${x.key.split('/')[0]}`)} className="font-medium hover:underline">{x.space}</Link>: {x.person}</li>)}{s.left.length > 20 && <li className="py-1.5 text-ink-3">And {s.left.length - 20} more.</li>}</ul>}
      </Panel>
      {script && <Panel title="Script to review" note="Removes what the owner said no to and is still there. Run it with -WhatIf first. Lantern never runs it." className="no-print" bodyClass="p-0" action={<CodeActions code={script} filename="remove-access-after-review.ps1" />}><details className="p-4"><summary className="cursor-pointer text-sm font-medium">Show the script</summary><pre tabIndex={0} role="region" aria-label="Script for what is left" className="mt-3 max-h-96 overflow-auto font-mono text-xs">{script}</pre></details></Panel>}
      {!mine?.answeredAt && <Panel title={late ? 'Reminder to the owner' : 'Message to the owner'} note={late ? 'Lantern sends nothing. Copy it and send it yourself.' : 'Send it together with the list. Lantern sends nothing.'} className="no-print" action={<CodeActions code={message} filename="message.txt" />}><p className="text-sm whitespace-pre-line text-ink-2">{message.trim()}</p></Panel>}
      <ReviewAnswers key={r.owner.id} review={r} tenantId={tenantId} canEdit={canEdit} />
      {r.spaces.map((s) => <Space key={s.id} s={s} href={access(s.id)} access={access} />)}
      <Notice>A person without a remark can still have access they do not need. Only the owner knows. Groups that fill themselves by a rule are changed in the rule, not here.</Notice>
    </div>;
  }
  const o = reviewOverview(datasets, now, inactiveDays);
  if (!o) return <Empty icon={ClipboardCheck} title="Users or groups could not be read">Lantern needs both to know who can review what.</Empty>;
  // An owner who left still has an open review. It must not disappear with them.
  const known = new Set(o.owners.map((x) => x.id)), lost = records.filter((x) => !known.has(x.owner)), former = lost.find((x) => x.owner === owner), all = [...o.owners.map((x) => x.id), ...lost.map((x) => x.owner)].map((id) => ({ id, ...status(id) })), by = new Map(all.map((x) => [x.id, x])), many = (...s: ReviewState[]) => all.filter((x) => s.includes(x.state)).length, left = all.reduce((k, x) => k + x.left.length, 0), started = all.length - many('not_sent'), answered = started - many('waiting', 'late');
  const ask = ownersToAsk(o, new Set(records.map((x) => x.owner))), together = ask.slice(0, MAX_LISTS), guests = o.owners.filter((x) => x.guest).length;
  return <div className="space-y-4">
    {started > 0 && <Panel title="Progress"><dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{([['Asked', `${started} of ${all.length}`, ''], ['Answered', `${answered} of ${started}`, ''], ['Late', many('late'), many('late') ? 'text-critical' : ''], ['Access not removed', left, left ? 'text-critical' : '']] as const).map(([l, x, tone]) => <div key={l}><dt className="text-sm text-ink-2">{l}</dt><dd className={cn('text-xl font-semibold tabular-nums', tone)}>{x}</dd></div>)}</dl></Panel>}
    {owner && <Notice tone="medium">That person owns nothing in the latest assessment, or cannot sign in.</Notice>}
    {former && <Panel title={`Access review for ${former.ownerName}`} action={<Pill tone={REVIEW_STATES[by.get(former.owner)!.state].tone}>{REVIEW_STATES[by.get(former.owner)!.state].label}</Pill>}><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-ink-2">{by.get(former.owner)!.text} Ask the new owner instead, and clear this one.</p>{canEdit && <ReviewProgress tenantId={tenantId} owner={former.owner} state="done" suggested="" onlyClear />}</div></Panel>}
    <Gaps gaps={o.gaps} />
    {together.length > 1 && <Panel title="Ask everyone at once" note="One file with a list and a message for each owner. Lantern sends nothing." action={<MessageLanguage tenantId={tenantId} lang={lang} canEdit={canEdit} />}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><p className="min-w-0 flex-1 basis-72 text-ink-2">{count(ask.length, 'owner has', 'owners have')} not been asked yet.{ask.length > together.length && ` The file has the first ${together.length}. Mark them as sent, and the next ones come after that.`}{guests > 0 && ` ${count(guests, 'owner is a guest and is', 'owners are guests and are')} left out. Open that list yourself and decide if it can leave the company.`}</p>
        <div className="flex flex-wrap items-end gap-2"><a href={`/api/t/${tenantId}/access-review?owner=all`} className={buttonClass('primary')}><Download />Download {together.length} lists</a>{canEdit && <ReviewTogether key={together.length} tenantId={tenantId} owners={together.map((x) => x.id)} suggested={new Date(Date.parse(today) + 14 * 86_400_000).toISOString().slice(0, 10)} />}</div></div>
    </Panel>}
    {o.unowned.length > 0 && <Panel title="Nobody to ask" note="These have no owner who can sign in. Choose an owner first.">
      <ul className="-my-1 grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">{o.unowned.slice(0, 12).map((g) => <li key={g.id} className="flex min-w-0 items-baseline justify-between gap-3 py-1"><Link href={access(g.id)} className="min-w-0 truncate py-0.5 font-medium hover:underline">{g.name}</Link><span className="shrink-0 text-ink-2">{count(g.people, 'member', 'members')}</span></li>)}</ul>
      {o.unowned.length > 12 && <p className="mt-2 text-sm text-ink-3">And {o.unowned.length - 12} more.</p>}
    </Panel>}
    <DataTable name="access-review-owners" empty="Nothing matches these filters." columns={[{ key: 'name', label: 'Owner' }, { key: 'status', label: 'Status', kind: 'pill', filter: true, tones: TONES }, { key: 'check', label: 'Worth a question', kind: 'number' }, { key: 'type', label: 'Type', filter: true, hideOnMobile: true }, { key: 'spaces', label: 'Teams and groups', kind: 'number', hideOnMobile: true }, { key: 'people', label: 'People', kind: 'number', hideOnMobile: true }]}
      rows={[...lost.map((x) => ({ id: x.owner, href: review(x.owner), sub: 'Owns nothing now, or cannot sign in', cells: { name: x.ownerName, status: REVIEW_STATES[by.get(x.owner)!.state].label, type: x.owner.startsWith('guest:') ? 'Guest' : 'Person', spaces: 0, people: 0, check: 0 } })), ...o.owners.slice(0, MAX_ROWS).map((x) => ({ id: x.id, href: review(x.id), sub: x.email, cells: { name: x.name, status: REVIEW_STATES[by.get(x.id)!.state].label, type: x.guest ? 'Guest' : 'Person', spaces: x.spaces, people: x.people, check: x.toCheck } }))]} />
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
