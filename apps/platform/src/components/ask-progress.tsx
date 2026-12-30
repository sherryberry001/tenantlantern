'use client';
import type { AskState } from '@lantern/core';
import { Button } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { type AskStep, saveAsked } from '@/server/actions';
import { toast } from './toast';

const NEXT: Record<AskState, [AskStep, string][]> = {
  'Not asked': [['sent', 'Mark as sent']], 'Something new': [['sent', 'Mark as sent'], ['answered', 'Already answered']], 'No answer yet': [['answered', 'Got an answer'], ['sent', 'Reminder sent']], Waiting: [['answered', 'Got an answer']], Answered: [],
};
/** Lantern sends nothing, so a person says what has happened. */
export function AskProgress({ tenantId, id, state, about }: { tenantId: string; id: string; state: AskState; about: string }) {
  const router = useRouter(), [pending, start] = useTransition(), go = (step: AskStep) => start(async () => { const r = await saveAsked(tenantId, id, step); if (r.error) toast(r.error, 'error'); else toast('Saved.'); router.refresh(); });
  return <div className="no-print flex flex-wrap gap-2">{NEXT[state].map(([step, label]) => <Button key={step} aria-label={`${label}, ${about}`} disabled={pending} onClick={() => go(step)}>{label}</Button>)}{state !== 'Not asked' && <Button variant="ghost" aria-label={`Clear, ${about}`} disabled={pending} onClick={() => go('clear')}>Clear</Button>}</div>;
}
