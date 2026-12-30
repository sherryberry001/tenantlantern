'use client';
import { Button, cn, fieldClass, Pill, Severity } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { answerChange } from '@/server/actions';
import { ANSWER, type Answer } from './change-labels';
import { toast } from './toast';

export interface OpenChange { id: number; priority: string; what: string; who: string; detail: string; by: string | null; found: string; answer: Answer | null; answered: string | null; note: string }

/** One change and the answers to "did someone mean to do this?". */
export function ChangeCheck({ tenantId, change: c, canEdit }: { tenantId: string; change: OpenChange; canEdit: boolean }) {
  const router = useRouter(), [pending, start] = useTransition(), [note, setNote] = useState(c.note), title = `${c.what}: ${c.who}`, done = c.answer === 'expected' || c.answer === 'settled';
  const save = (answer: Answer | null) => start(async () => { const r = await answerChange(tenantId, c.id, answer, note); if (r.error) toast(r.error, 'error'); else toast(answer ? `Saved as: ${ANSWER[answer].toLowerCase()}.` : 'The answer is removed.'); router.refresh(); });
  return <li className="flex flex-col gap-3 py-3 lg:flex-row lg:items-start lg:justify-between" aria-label={title}>
    <div className="min-w-0 text-sm">
      <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{title}</span>{!done && <Severity level={c.priority} />}{c.answer && <Pill tone={c.answer === 'look' ? 'medium' : 'muted'}>{ANSWER[c.answer]}</Pill>}</p>
      <p className="break-words text-ink-2">{c.detail}</p>
      <p className="text-ink-3">{c.by ? `Changed by ${c.by}. ` : ''}Found {c.found}.{c.answered ? ` Answered by ${c.answered}.` : ''}{c.note && !(canEdit && !done) ? ` Note: ${c.note}` : ''}</p>
    </div>
    {canEdit && (done ? <Button variant="ghost" disabled={pending} onClick={() => save(null)} aria-label={`Undo the answer for ${title}`}>Undo</Button> : <div className="flex shrink-0 flex-wrap items-center gap-2">
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note, such as a case number" aria-label={`Note for ${title}`} className={cn(fieldClass, 'w-full sm:w-56')} />
      {c.answer === 'look' ? <Button disabled={pending} onClick={() => save('settled')} aria-label={`Put right: ${title}`}>Put right</Button> : <Button variant="secondary" disabled={pending} onClick={() => save('look')} aria-label={`Look into it: ${title}`}>Look into it</Button>}
      <Button variant="secondary" disabled={pending} onClick={() => save('expected')} aria-label={`Expected: ${title}`}>Expected</Button>
    </div>)}
  </li>;
}
