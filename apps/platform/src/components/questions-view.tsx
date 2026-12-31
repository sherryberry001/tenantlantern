import { ANSWER_WORD, type AnswerState, CONTROL_BY_ID, type Lang, type SecurityAnswer, type SecurityQuestions } from '@lantern/core';
import { Empty, Notice, Panel, Pill } from '@lantern/ui';
import { MessageCircleQuestion } from 'lucide-react';
import Link from 'next/link';
import { CodeActions } from './code-actions';

const TONE: Record<AnswerState, 'good' | 'medium' | 'high' | 'muted'> = { Yes: 'good', Partly: 'medium', No: 'high', 'Not known': 'muted', 'You answer': 'muted' };
/** Answers to paste in a form. The questions and answers follow the language of the messages. */
export function QuestionsView({ asked: q, base, lang }: { asked: SecurityQuestions | null; base: string; lang: Lang }) {
  if (!q) return <Empty icon={MessageCircleQuestion} title="The evidence is no longer stored">Run a new assessment to get the answers.</Empty>;
  const mine = q.answers.filter((a) => a.state !== 'You answer'), yours = q.answers.filter((a) => a.state === 'You answer'), c = q.count;
  const item = (a: SecurityAnswer) => <li key={a.key} aria-label={a.question} className="py-4"><div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2"><h3 lang={lang} className="min-w-0 flex-1 basis-72 font-medium">{a.question}</h3>{a.state !== 'You answer' && <Pill tone={TONE[a.state]}>{ANSWER_WORD[lang][a.state]}</Pill>}</div><p lang={lang} className="mt-1 text-sm text-ink-2">{a.text}</p>
    {(a.path || a.open.length > 0) && <p className="no-print mt-1.5 flex flex-wrap gap-x-4 text-sm">{a.path && <Link href={`${base}${a.path}`} className="py-1 text-accent underline">See the evidence</Link>}{a.open.map((id) => <Link key={id} href={`${base}/findings/${id}`} className="py-1 text-ink-2 underline">{CONTROL_BY_ID.get(id)!.remediation.summary}</Link>)}</p>}</li>;
  return <div className="space-y-4">
    <Notice tone="medium" title="Check every answer before you sign">You are responsible for what you write in a form, and an insurance company can refuse to pay if an answer was wrong. Lantern says yes only when all the data was read and nothing is left to do. Read the exact words in your form, since companies ask in different ways.</Notice>
    <Panel title="Answered from the evidence" note={`${c.Yes} yes, ${c.Partly} partly, ${c.No} no${c['Not known'] ? `, ${c['Not known']} not known` : ''}. This is about Microsoft 365 and your domains, not about other systems.`} action={<CodeActions code={q.text} filename="security-questions.txt" />}><ul className="-my-4 divide-y">{mine.map(item)}</ul></Panel>
    <Panel title="You answer these" note="They are in most forms, but Lantern reads nothing that can answer them. This is where to look."><ul className="-my-4 divide-y">{yours.map(item)}</ul></Panel>
    <Notice>The questions are common ones in our own words, not from a certain company or standard. The answers can be in English or Swedish. Choose the language for messages under <Link href={`${base}/settings`} className="underline">Tenant settings</Link>.</Notice>
  </div>;
}
