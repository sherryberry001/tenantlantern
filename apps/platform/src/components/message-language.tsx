'use client';
import { type Lang, LANGUAGES } from '@lantern/core';
import { cn, fieldClass } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { saveMessageLanguage } from '@/server/actions';
import { toast } from './toast';

/** The language of every message Lantern prepares for this tenant. */
export function MessageLanguage({ tenantId, lang, canEdit }: { tenantId: string; lang: Lang; canEdit: boolean }) {
  const router = useRouter(), [pending, start] = useTransition(), [value, setValue] = useState(lang);
  const save = (next: Lang) => { setValue(next); start(async () => { const r = await saveMessageLanguage(tenantId, next); if (r.error) { setValue(lang); toast(r.error, 'error'); } else { toast('Saved.'); router.refresh(); } }); };
  return <label className="no-print flex items-center gap-2 text-sm text-ink-2">Messages in<select value={value} disabled={pending || !canEdit} onChange={(e) => save(e.target.value as Lang)} className={cn(fieldClass, 'w-auto')}>{Object.entries(LANGUAGES).map(([k, l]) => <option key={k} value={k} lang={k}>{l}</option>)}</select></label>;
}
