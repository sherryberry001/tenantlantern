'use client';
import { Button, cn, fieldClass, Panel, Pill } from '@lantern/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { WorkStatus } from '@/db/schema';
import { planSteps } from '@/server/actions';
import { WORK_LABEL } from '@/server/roles';
import { WORK_TONE } from './remediation-panel';
import { toast } from './toast';

export interface TaskStep { controlId: string; step: number; title: string; status: WorkStatus; assigneeId: string; dueDate: string }
export function PlanTasks({ tenantId, base, steps, people }: { tenantId: string; base: string; steps: TaskStep[]; people: { id: string; name: string }[] }) {
  const router = useRouter(), [pending, start] = useTransition(), [rows, setRows] = useState(steps);
  const set = (id: string, x: Partial<TaskStep>) => setRows((r) => r.map((s) => (s.controlId === id ? { ...s, ...x } : s)));
  const names = <>{people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</>;
  return (
    <Panel title="Make it happen" note="An owner and a date for each step. They become tasks in Remediation." className="no-print" action={<Link href={`${base}/remediation`} className="text-sm text-accent hover:underline">Remediation</Link>}>
      <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await planSteps(tenantId, rows.map(({ controlId, step, assigneeId, dueDate }) => ({ controlId, step, assigneeId, dueDate }))); if (r.error) toast(r.error, 'error'); else { toast('Tasks saved.'); router.refresh(); } }); }}>
        {rows.length > 1 && <label className="mb-3 flex max-w-sm flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">Same owner for all<select value="" onChange={(e) => setRows((r) => r.map((s) => ({ ...s, assigneeId: e.target.value })))} className={cn(fieldClass, 'w-auto flex-1')}><option value="" disabled>Choose</option>{names}</select></label>}
        <ul className="divide-y border-y">{rows.map((s) => <li key={s.controlId} className="grid items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_12rem_10rem]">
          <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm"><Link href={`${base}/findings/${s.controlId}`} className="font-medium hover:underline">{s.step}. {s.title}</Link>{s.status !== 'open' && <Pill tone={WORK_TONE[s.status]}>{WORK_LABEL[s.status]}</Pill>}</span>
          <select aria-label={`Owner of step ${s.step}`} value={s.assigneeId} onChange={(e) => set(s.controlId, { assigneeId: e.target.value })} className={fieldClass}><option value="">Nobody</option>{names}</select>
          <input type="date" aria-label={`Due date of step ${s.step}`} value={s.dueDate} onChange={(e) => set(s.controlId, { dueDate: e.target.value })} className={fieldClass} /></li>)}</ul>
        <Button type="submit" variant="primary" disabled={pending} className="mt-4">Save tasks</Button>
      </form>
    </Panel>
  );
}
