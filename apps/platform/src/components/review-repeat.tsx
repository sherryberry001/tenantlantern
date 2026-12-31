'use client';
import { REPEATS } from '@lantern/core';
import { cn, fieldClass } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { saveReviewRepeat } from '@/server/actions';
import { toast } from './toast';

/** How long an answer lasts before the owner is asked again. */
export function ReviewRepeat({ tenantId, months, canEdit }: { tenantId: string; months: number; canEdit: boolean }) {
  const router = useRouter(), [pending, start] = useTransition(), [value, setValue] = useState(months);
  const save = (next: number) => { setValue(next); start(async () => { const r = await saveReviewRepeat(tenantId, next); if (r.error) { setValue(months); toast(r.error, 'error'); } else { toast('Saved.'); router.refresh(); } }); };
  return <label className="no-print flex items-center gap-2 text-sm text-ink-2">Ask again<select value={value} disabled={pending || !canEdit} onChange={(e) => save(Number(e.target.value))} className={cn(fieldClass, 'w-auto')}><option value={0}>Never</option>{REPEATS.map((m) => <option key={m} value={m}>Every {m} months</option>)}</select></label>;
}
