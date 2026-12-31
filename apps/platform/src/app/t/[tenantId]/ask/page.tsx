import { type AskGroups, askStatus, questionsByPerson, sortAsked } from '@lantern/core';
import { Empty, Notice, PageHeader, Panel, Pill } from '@lantern/ui';
import { MessageCircleQuestion } from 'lucide-react';
import Link from 'next/link';
import { AskProgress } from '@/components/ask-progress';
import { CodeActions, SaveFile } from '@/components/code-actions';
import { MessageLanguage } from '@/components/message-language';
import { DataGaps } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

const SHOWN = 100, TONE = { 'Not asked': undefined, 'Something new': 'medium', 'No answer yet': 'high', Waiting: 'low', Answered: 'good' } as const;
const people = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`, ago = (n: number) => (n ? `${n} ${n === 1 ? 'day' : 'days'} ago` : 'today');
export const metadata = { title: 'Who to ask' };
export default async function Ask({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params), d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const asked = v.c.tenant.settings.asked ?? {}, today = new Date(), q = questionsByPerson(d, v.now, v.settings.inactiveUserDays, v.lang, Object.fromEntries(Object.entries(asked).filter(([, a]) => !a.answeredAt && askStatus([], a, today).state === 'No answer yet').map(([id, a]) => [id, a.at])), v.settings.inactiveSiteDays);
  const s = sortAsked(q, asked, today), count = (x: string) => s.open.filter((p) => p.status.state === x).length, todo = s.open.filter((p) => p.status.state !== 'Waiting'), waiting = count('Waiting') + count('No answer yet'), late = count('No answer yet');
  const row = (p: AskGroups['open'][number]) => <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-72"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Link href={`${v.base}/graph?${new URLSearchParams({ view: 'access', from: `user:${p.id}` })}`} className="font-medium hover:underline">{p.name}</Link>{p.status.state !== 'Not asked' && <><Pill tone={TONE[p.status.state]}>{p.status.state}</Pill><span className="text-xs text-ink-2">{p.status.state === 'Answered' || p.status.state === 'Something new' ? 'Answered' : 'Asked'} {ago(p.status.days)}{p.status.fresh > 0 && `, ${p.status.fresh} new since`}</span></>}</div><p className="truncate text-xs text-ink-3">{p.email}</p><ul className="mt-1.5 flex flex-wrap gap-1.5">{p.questions.map((x) => <li key={x.key}><Link href={`${v.base}${x.path}`} className="hover:underline"><Pill>{x.title}</Pill></Link></li>)}</ul>
    <details className="mt-2"><summary className="cursor-pointer text-sm text-ink-2">{p.status.state === 'No answer yet' ? 'Read the reminder' : 'Read the message'}</summary><pre tabIndex={0} role="region" aria-label={`Message to ${p.name}`} lang={v.lang} className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-sans text-sm whitespace-pre-wrap">{p.message}</pre></details></div><div className="flex flex-col items-start gap-2 sm:items-end"><CodeActions code={p.message} filename={`ask-${p.id.slice(0, 8)}.txt`} />{v.canEdit && <AskProgress tenantId={v.c.tenant.id} id={p.id} state={p.status.state} about={p.name} />}</div></li>;
  return (
    <>
      <PageHeader title="Who to ask" lead="Everything that only a person can answer, in one message each."><div className="flex flex-wrap items-center gap-2"><MessageLanguage tenantId={v.c.tenant.id} lang={v.lang} canEdit={v.canEdit} />{todo.length > 1 && <SaveFile content={todo.map((p) => p.message).join(`\n${'='.repeat(60)}\n\n`)} filename="questions.txt" type="text/plain" label={todo.length === q.people.length ? 'All messages' : `${todo.length} messages to send`} />}</div></PageHeader>
      <DataGaps a={v.latest.assessment} keys={['users', 'groups', 'mfaRegistration', 'roleAssignments']} />
      {!q.people.length && !q.groups.length && !s.gone.length ? <Empty icon={MessageCircleQuestion} title="Nobody to ask">Nothing in the data that could be read needs an answer from someone.</Empty> : <div className="space-y-4">
        {q.people.length > 0 && <p className="text-ink-2">{waiting || s.answered.length ? `${people(todo.length - late)} to ask, ${waiting} with no answer yet and ${s.answered.length} answered.${late ? ` ${late} ${late === 1 ? 'needs' : 'need'} a reminder.` : ''}` : `${people(q.people.length)} to ask.${q.instead > q.people.length ? ` One message each instead of ${q.instead} in total.` : ''}`} Lantern sends nothing.</p>}
        {s.open.length > 0 && <Panel title="One message each" note="Owners and administrators. Read it before you send it, and change what does not sound like you. Mark it as sent, and Lantern keeps track.">
          <ul className="-my-3 divide-y">{s.open.slice(0, SHOWN).map(row)}</ul>
          {s.open.length > SHOWN && <p className="mt-3 border-t pt-2 text-sm text-ink-3">And {people(s.open.length - SHOWN)} more. They show up here when the first ones have answered.</p>}
        </Panel>}
        {q.groups.length > 0 && <Panel title="The same message to many" note="About how they sign in. People who get a message of their own are left out, so nobody is asked twice.">
          <ul className="-my-3 divide-y">{q.groups.map((g) => { const id = `group:${g.key}`, a = asked[id]; return <li key={g.key} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-72"><Link href={`${v.base}/identity?view=methods`} className="font-medium hover:underline">{g.title}</Link><p className="text-sm text-ink-2">{people(g.people)}, as hidden recipients{a && `. Sent ${ago(askStatus([], a, today).days)}, and these are still left`}</p></div><div className="flex flex-col items-start gap-2 sm:items-end"><CodeActions code={g.message} filename={`mfa-${g.key}.txt`} />{v.canEdit && <AskProgress tenantId={v.c.tenant.id} id={id} state="Not asked" about={g.title} />}</div></li>; })}</ul>
        </Panel>}
        {s.answered.length + s.gone.length > 0 && <Panel title="Done" note="They come back if something new needs an answer.">
          {s.answered.length > 0 && <details><summary className="cursor-pointer py-1 text-sm font-medium">{people(s.answered.length)} answered</summary><ul className="divide-y">{s.answered.map(row)}</ul></details>}
          {s.gone.length > 0 && <p className={s.answered.length ? 'mt-2 border-t pt-2 text-sm text-ink-2' : 'text-sm text-ink-2'}>No question left in the latest assessment: {s.gone.slice(0, 20).map((g) => g.name).join(', ')}{s.gone.length > 20 && ` and ${s.gone.length - 20} more`}. If some data could not be read, a question can be missing here without being solved.</p>}
        </Panel>}
        <Notice>A message only names teams that the person owns. Lantern does not see your mail, so say when you have sent it and when the answer came. If someone here is not a person, open the account and mark it.</Notice>
      </div>}
    </>
  );
}
