import { questionsByPerson } from '@lantern/core';
import { Empty, Notice, PageHeader, Panel, Pill } from '@lantern/ui';
import { MessageCircleQuestion } from 'lucide-react';
import Link from 'next/link';
import { CodeActions, SaveFile } from '@/components/code-actions';
import { MessageLanguage } from '@/components/message-language';
import { DataGaps } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

const SHOWN = 100;
const people = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`;
export const metadata = { title: 'Who to ask' };
export default async function Ask({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params), d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const q = questionsByPerson(d, v.now, v.settings.inactiveUserDays, v.lang), saved = q.instead - q.people.length;
  return (
    <>
      <PageHeader title="Who to ask" lead="Everything that only a person can answer, in one message each."><div className="flex flex-wrap items-center gap-2"><MessageLanguage tenantId={v.c.tenant.id} lang={v.lang} canEdit={v.canEdit} />{q.people.length > 1 && <SaveFile content={q.all} filename="questions.txt" type="text/plain" label="All messages" />}</div></PageHeader>
      <DataGaps a={v.latest.assessment} keys={['users', 'groups', 'mfaRegistration', 'roleAssignments']} />
      {!q.people.length && !q.groups.length ? <Empty icon={MessageCircleQuestion} title="Nobody to ask">Nothing in the data that could be read needs an answer from someone.</Empty> : <div className="space-y-4">
        {q.people.length > 0 && <p className="text-ink-2">{people(q.people.length)} to ask.{saved > 0 && ` One message each instead of ${q.instead} in total.`} Lantern sends nothing.</p>}
        {q.people.length > 0 && <Panel title="One message each" note="Owners and administrators. Read it before you send it, and change what does not sound like you. The language is used for every message in Lantern.">
          <ul className="-my-3 divide-y">{q.people.slice(0, SHOWN).map((p) => <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-72"><Link href={`${v.base}/graph?${new URLSearchParams({ view: 'access', from: `user:${p.id}` })}`} className="font-medium hover:underline">{p.name}</Link><p className="truncate text-xs text-ink-3">{p.email}</p><ul className="mt-1.5 flex flex-wrap gap-1.5">{p.questions.map((x) => <li key={x.key}><Link href={`${v.base}${x.path}`} className="hover:underline"><Pill>{x.title}</Pill></Link></li>)}</ul>
            <details className="mt-2"><summary className="cursor-pointer text-sm text-ink-2">Read the message</summary><pre tabIndex={0} role="region" aria-label={`Message to ${p.name}`} lang={v.lang} className="mt-2 max-h-96 overflow-auto rounded-md border p-4 font-sans text-sm whitespace-pre-wrap">{p.message}</pre></details></div><CodeActions code={p.message} filename={`ask-${p.id.slice(0, 8)}.txt`} /></li>)}</ul>
          {q.people.length > SHOWN && <p className="mt-3 border-t pt-2 text-sm text-ink-3">And {people(q.people.length - SHOWN)} more. They are in the file with all messages.</p>}
        </Panel>}
        {q.groups.length > 0 && <Panel title="The same message to many" note="About how they sign in. People who get a message of their own are left out, so nobody is asked twice.">
          <ul className="-my-3 divide-y">{q.groups.map((g) => <li key={g.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><div className="min-w-0 flex-1 basis-72"><Link href={`${v.base}/identity?view=methods`} className="font-medium hover:underline">{g.title}</Link><p className="text-sm text-ink-2">{people(g.people)}, as hidden recipients</p></div><CodeActions code={g.message} filename={`mfa-${g.key}.txt`} /></li>)}</ul>
        </Panel>}
        <Notice>A message only names teams that the person owns. Lantern does not remember who you have asked. When the answers have led to a change, the next assessment shows it, and the question goes away. If someone here is not a person, open the account and mark it.</Notice>
      </div>}
    </>
  );
}
