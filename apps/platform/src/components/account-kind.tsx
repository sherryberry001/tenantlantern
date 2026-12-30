'use client';
import { ACCOUNT_KINDS, type AccountKind } from '@lantern/core';
import { cn, fieldClass } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { saveAccountKind } from '@/server/actions';
import { toast } from './toast';

/** Tells Lantern what an account is for. Changes nothing in Microsoft 365. */
export function AccountKindPicker({ tenantId, userId, kind }: { tenantId: string; userId: string; kind: AccountKind | '' }) {
  const router = useRouter(), [pending, start] = useTransition(), [value, setValue] = useState(kind);
  const save = (next: AccountKind | '') => { setValue(next); start(async () => { const r = await saveAccountKind(tenantId, userId, next); if (r.error) { setValue(value); toast(r.error, 'error'); } else { toast('Saved.'); router.refresh(); } }); };
  return <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
    <label className="flex items-center gap-2 text-ink-2">This account is<select value={value} disabled={pending} onChange={(e) => save(e.target.value as AccountKind | '')} className={cn(fieldClass, 'w-auto')}><option value="">A person</option>{Object.entries(ACCOUNT_KINDS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select></label>
    {value && <p className="min-w-0 flex-1 basis-72 text-ink-2">{ACCOUNT_KINDS[value].effect} The score does not change.</p>}
  </div>;
}
