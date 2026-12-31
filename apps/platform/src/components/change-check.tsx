'use client';
import type { UndoPlan } from '@lantern/core';
import { Button, cn, fieldClass, Pill, Severity } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { answerChange } from '@/server/actions';
import { ANSWER, type Answer } from './change-labels';
import { CodeActions } from './code-actions';
import { toast } from './toast';

export interface OpenChange { id: number; priority: string; what: string; who: string; detail: string; by: string | null; found: string; answer: Answer | null; answered: string | null; note: string; /** How to put it back. null for changes saved by an older version. */ undo: UndoPlan | null; /** Whether the latest assessment still has it. null when it cannot tell. */ still: boolean | null }

/** One change and the answers to "did someone mean to do this?". */
export function ChangeCheck({ tenantId, change: c, canEdit }: { tenantId: string; change: OpenChange; canEdit: boolean }) {
  const router = useRouter(), [pending, start] = useTransition(), [note, setNote] = useState(c.note), title = `${c.what}: ${c.who}`, done = c.answer === 'expected' || c.answer === 'settled';
  const save = (answer: Answer | null) => start(async () => { const r = await answerChange(tenantId, c.id, answer, note); if (r.error) toast(r.error, 'error'); else toast(answer ? `Saved as: ${ANSWER[answer].toLowerCase()}.` : 'The answer is removed.'); router.refresh(); });
  return <li className="flex flex-col gap-3 py-3 lg:flex-row lg:items-start lg:justify-between" aria-label={title}>
    <div className="min-w-0 text-sm">
      <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{title}</span>{!done && <Severity level={c.priority} />}{c.answer && <Pill tone={c.answer === 'look' ? 'medium' : 'muted'}>{ANSWER[c.answer]}</Pill>}{c.still === false && c.answer !== 'expected' && <Pill tone="good">Already put back</Pill>}{c.still && c.answer === 'settled' && <Pill tone="high">Still in place</Pill>}</p>
      <p className="break-words text-ink-2">{c.detail}</p>
      <p className="text-ink-3">{c.by ? `Changed by ${c.by}. ` : ''}Found {c.found}.{c.answered ? ` Answered by ${c.answered}.` : ''}{c.note && !(canEdit && !done) ? ` Note: ${c.note}` : ''}</p>
      {c.undo && c.answer !== 'expected' && c.still !== false && <PutBack plan={c.undo} still={c.still} title={title} id={c.id} />}
    </div>
    {canEdit && (done ? <Button variant="ghost" disabled={pending} onClick={() => save(null)} aria-label={`Undo the answer for ${title}`}>Undo</Button> : <div className="flex shrink-0 flex-wrap items-center gap-2">
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note, such as a case number" aria-label={`Note for ${title}`} className={cn(fieldClass, 'w-full sm:w-56')} />
      {c.answer === 'look' ? <Button disabled={pending} onClick={() => save('settled')} aria-label={`Put right: ${title}`}>Put right</Button> : <Button variant="secondary" disabled={pending} onClick={() => save('look')} aria-label={`Look into it: ${title}`}>Look into it</Button>}
      <Button variant="secondary" disabled={pending} onClick={() => save('expected')} aria-label={`Expected: ${title}`}>Expected</Button>
    </div>)}
  </li>;
}

function PutBack({ plan: p, still, title, id }: { plan: UndoPlan; still: boolean | null; title: string; id: number }) {
  return <details className="mt-2"><summary className="cursor-pointer text-ink-2" aria-label={`How to put it back: ${title}`}>How to put it back</summary>
    <div className="mt-2 max-w-3xl space-y-3 rounded-md border p-4">
      <ol className="list-decimal space-y-1 pl-5">{p.steps.map((s) => <li key={s} className="break-words">{s}</li>)}</ol>
      <p><span className="font-medium">Before you do it:</span> {p.careful}</p>
      {p.script && <><p className="text-ink-2">Or use this script. Read it, and run it with -WhatIf first. Lantern never runs it.</p><pre tabIndex={0} role="region" aria-label={`Script for ${title}`} className="max-h-96 overflow-auto rounded-md border p-4 font-mono text-xs">{p.script}</pre><CodeActions code={p.script} filename={`put-back-${id}.ps1`} /></>}
      <p className="text-ink-3">{still ? 'The latest assessment still has this change. Run a new one afterwards to see that it is gone.' : 'Lantern cannot tell from the latest assessment whether this change is still there.'}</p>
    </div>
  </details>;
}
