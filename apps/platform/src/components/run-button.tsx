'use client';
import { Button } from '@guardian/ui';
import { LoaderCircle, Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { startAssessment } from '@/server/actions';
import { toast } from './toast';

/** Shows real queue progress, read from the job. */
export function RunButton({ tenantId, jobId, canRun, label = 'Run assessment' }: { tenantId: string; jobId: string | null; canRun: boolean; label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition(), [progress, setProgress] = useState(0), [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!jobId) return;
    let live = true;
    const poll = async () => {
      if (!live) return;
      try {
        const r = await fetch(`/api/t/${tenantId}/jobs/${jobId}`, { cache: 'no-store' });
        if (r.ok) {
          const j = (await r.json()) as { status: string; progress: number; waiting: boolean };
          if (j.status === 'succeeded') { toast('Assessment complete.'); router.refresh(); return; }
          if (j.status === 'failed') { toast('The assessment failed. See Automation for details.', 'error'); router.refresh(); return; }
          setProgress(j.progress); setWaiting(j.waiting);
        }
      } catch { /* try again */ }
      setTimeout(poll, 700);
    };
    void poll();
    return () => { live = false; };
  }, [jobId, tenantId, router]);
  if (jobId) return <Button variant="primary" disabled aria-live="polite" className="disabled:opacity-90"><LoaderCircle className="animate-spin" />{waiting ? 'Waiting to try again' : `Assessing, ${progress}%`}</Button>;
  return <Button variant="primary" disabled={!canRun || pending} title={canRun ? undefined : 'Needs the analyst role'} onClick={() => start(async () => { const r = await startAssessment(tenantId); if (r.error) toast(r.error, 'error'); router.refresh(); })}><Play />{label}</Button>;
}
