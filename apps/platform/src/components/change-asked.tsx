'use client';
import { Button } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { markChangesAsked } from '@/server/actions';
import { toast } from './toast';

export function ChangeAsked({ tenantId, person, name, changes }: { tenantId: string; person: string; name: string; changes: number[] }) {
  const router = useRouter(), [pending, start] = useTransition();
  return <Button disabled={pending} aria-label={`Mark as sent, ${name}`} onClick={() => start(async () => { const r = await markChangesAsked(tenantId, person, changes); if (r.error) toast(r.error, 'error'); else toast('Marked as sent.'); router.refresh(); })}>Mark as sent</Button>;
}
