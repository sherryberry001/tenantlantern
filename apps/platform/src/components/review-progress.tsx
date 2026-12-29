'use client';
import type { ReviewState } from '@lantern/core';
import { Button, cn, fieldClass } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { clearReview, markReviewSent, type Result } from '@/server/actions';
import { toast } from './toast';

/** Lantern sends nothing, so a person says when the list went out. */
export function ReviewProgress({ tenantId, owner, state, suggested, onlyClear }: { onlyClear?: boolean; tenantId: string; owner: string; state: ReviewState; suggested: string }) {
  const router = useRouter(), [pending, start] = useTransition(), [due, setDue] = useState(suggested), [again, setAgain] = useState(false);
  const go = (fn: () => Promise<Result>, ok: string) => start(async () => { const r = await fn(); if (r.error) toast(r.error, 'error'); else { toast(ok); setAgain(false); } router.refresh(); });
  if (state !== 'not_sent' && !again) return <div className="flex flex-wrap gap-2">{!onlyClear && <Button disabled={pending} onClick={() => setAgain(true)}>{state === 'waiting' || state === 'late' ? 'Change date' : 'Start a new round'}</Button>}<Button variant="ghost" disabled={pending} onClick={() => go(() => clearReview(tenantId, owner), 'Status cleared.')}>Clear status</Button></div>;
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); go(() => markReviewSent(tenantId, owner, due), state === 'waiting' || state === 'late' ? 'Date changed.' : 'Marked as sent.'); }}>
    <label className="text-xs text-ink-2">Answer by<input type="date" required value={due} onChange={(e) => setDue(e.target.value)} className={cn(fieldClass, 'mt-1')} /></label>
    <Button type="submit" variant="primary" disabled={pending}>{state === 'waiting' || state === 'late' ? 'Save' : 'Mark as sent'}</Button>{again && <Button variant="ghost" onClick={() => setAgain(false)}>Cancel</Button>}
  </form>;
}
