'use client';
import { cn } from '@guardian/ui';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

type T = { id: number; text: string; kind: 'info' | 'error' };
let push: ((t: T) => void) | null = null, seq = 0;
export const toast = (text: string, kind: T['kind'] = 'info') => push?.({ id: ++seq, text, kind });
export function Toaster() {
  const [list, set] = useState<T[]>([]);
  useEffect(() => { push = (t) => { set((l) => [...l.slice(-2), t]); setTimeout(() => set((l) => l.filter((x) => x.id !== t.id)), 6000); }; return () => { push = null; }; }, []);
  return <div role="status" aria-live="polite" className="no-print fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"><AnimatePresence>{list.map((t) => <motion.div key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className={cn('rounded-lg border bg-raised px-3.5 py-2.5 text-sm shadow-pop', t.kind === 'error' && 'border-critical/50')}>{t.text}</motion.div>)}</AnimatePresence></div>;
}
