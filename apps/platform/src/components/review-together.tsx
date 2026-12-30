'use client';
import { Button, cn, fieldClass } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { markReviewsSent } from '@/server/actions';
import { toast } from './toast';

/** Marks exactly the owners whose lists are in the file. */
export function ReviewTogether({ tenantId, owners, suggested }: { tenantId: string; owners: string[]; suggested: string }) {
  const router = useRouter(), [pending, start] = useTransition(), [due, setDue] = useState(suggested);
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await markReviewsSent(tenantId, owners, due); if (r.error) toast(r.error, 'error'); else toast('Marked as sent.'); router.refresh(); }); }}>
    <label className="text-xs text-ink-2">Answer by<input type="date" required value={due} onChange={(e) => setDue(e.target.value)} className={cn(fieldClass, 'mt-1')} /></label>
    <Button type="submit" disabled={pending}>Mark all {owners.length} as sent</Button>
  </form>;
}
