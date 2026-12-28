'use client';
import { Button, cn, fieldClass, Notice, Panel, Pill, type Tone } from '@guardian/ui';
import { FlaskConical } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { Role, WorkStatus } from '@/db/schema';
import { addNote, changeStatus, planWork, type Result, simulateFix } from '@/server/actions';
import { atLeast, type Transition, TRANSITIONS, WORK_LABEL } from '@/server/roles';
import { RunButton } from './run-button';
import { toast } from './toast';

export const WORK_TONE: Record<WorkStatus, Tone> = { open: 'muted', in_progress: 'low', awaiting_approval: 'medium', approved: 'accent', resolved: 'good', risk_accepted: 'high', false_positive: 'muted' };
interface Props { tenantId: string; controlId: string; open: boolean; demo: boolean; simulated: boolean; jobId: string | null; viewer: { id: string; role: Role }; work: { status: WorkStatus; assigneeId: string | null; dueDate: string | null; requestedBy: string | null; acceptedUntil: string | null } | null; people: { id: string; name: string }[]; events: { id: number; actor: string; body: string; kind: string; at: string }[] }

export function RemediationPanel(p: Props) {
  const router = useRouter(), [pending, start] = useTransition();
  const [step, setStep] = useState<Transition | null>(null), [why, setWhy] = useState(''), [until, setUntil] = useState(''), [note, setNote] = useState('');
  const status = p.work?.status ?? 'open', edit = atLeast(p.viewer.role, 'analyst');
  const go = (fn: () => Promise<Result>, ok: string, then?: () => void) => start(async () => { const r = await fn(); if (r.error) toast(r.error, 'error'); else { toast(ok); then?.(); } router.refresh(); });
  const move = (t: Transition) => { if (t.reason || t.until) { setStep(t); setWhy(''); setUntil(''); } else go(() => changeStatus(p.tenantId, p.controlId, t.to, {}), `Status is now ${WORK_LABEL[t.to].toLowerCase()}.`); };
  const own = status === 'awaiting_approval' && p.work?.requestedBy === p.viewer.id;
  return (
    <aside className="space-y-4" aria-label="Remediation">
      <Panel title="Remediation" action={<Pill tone={WORK_TONE[status]}>{WORK_LABEL[status]}</Pill>}>
        {!p.open && status === 'open' ? <p className="text-sm text-ink-2">This control has no open problem, so there is nothing to work on.</p> : <>
          {p.work?.acceptedUntil && <p className="mb-3 text-sm text-ink-2">Accepted until {p.work.acceptedUntil}. It opens again after that.</p>}
          {edit ? <>
            <form className="grid grid-cols-2 gap-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go(() => planWork(p.tenantId, p.controlId, { assigneeId: String(f.get('who')), dueDate: String(f.get('due')) }), 'Plan saved.'); }}>
              <label className="text-xs text-ink-2">Owner<select name="who" defaultValue={p.work?.assigneeId ?? ''} className={cn(fieldClass, 'mt-1')}><option value="">Nobody</option>{p.people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="text-xs text-ink-2">Due date<input type="date" name="due" defaultValue={p.work?.dueDate ?? ''} className={cn(fieldClass, 'mt-1')} /></label>
              <Button type="submit" disabled={pending} className="col-span-2">Save plan</Button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">{TRANSITIONS[status].filter((t) => atLeast(p.viewer.role, t.min)).map((t) => <Button key={t.to} variant={t.to === 'in_progress' || t.to === 'approved' ? 'primary' : 'secondary'} disabled={pending || (t.notRequester && own)} onClick={() => move(t)}>{t.label}</Button>)}</div>
            {own && <p className="mt-2 text-xs text-ink-3">You requested this approval, so someone else has to approve it.</p>}
            {step && <form className="mt-3 space-y-2 rounded-md bg-sunken p-3" onSubmit={(e) => { e.preventDefault(); go(() => changeStatus(p.tenantId, p.controlId, step.to, { reason: why, until: until || undefined }), `Status is now ${WORK_LABEL[step.to].toLowerCase()}.`, () => setStep(null)); }}>
              <label className="block text-xs text-ink-2">Reason for &quot;{step.label.toLowerCase()}&quot;<textarea autoFocus required minLength={5} value={why} onChange={(e) => setWhy(e.target.value)} rows={3} className={cn(fieldClass, 'mt-1 h-auto py-1.5')} /></label>
              {step.until && <label className="block text-xs text-ink-2">Review again on<input type="date" required value={until} onChange={(e) => setUntil(e.target.value)} className={cn(fieldClass, 'mt-1')} /></label>}
              <div className="flex gap-2"><Button type="submit" variant="primary" disabled={pending}>{step.label}</Button><Button variant="ghost" onClick={() => setStep(null)}>Cancel</Button></div>
            </form>}
            <p className="mt-3 text-xs text-ink-3">A finding becomes resolved when a new assessment passes. Nobody can set that by hand.</p>
          </> : <p className="text-sm text-ink-2">You can view this work, but changing it needs the analyst role.</p>}
        </>}
      </Panel>
      {p.demo && edit && (p.open || p.simulated) && <Panel title={<span className="flex items-center gap-1.5"><FlaskConical className="size-4 text-accent" />Try it in the demo</span>}>
        <p className="mb-3 text-sm text-ink-2">{p.simulated ? 'The fix is applied in the simulated tenant. Run an assessment to verify it.' : 'Apply the fix to the simulated tenant, then assess again to see before and after. Real tenants are never changed.'}</p>
        <div className="flex flex-wrap gap-2"><Button disabled={pending || !!p.jobId} onClick={() => go(() => simulateFix(p.tenantId, p.controlId, !p.simulated), p.simulated ? 'Simulated fix removed.' : 'Fix applied in the simulated tenant.')}>{p.simulated ? 'Undo simulated fix' : 'Simulate the fix'}</Button>{(p.simulated || p.jobId) && <RunButton tenantId={p.tenantId} jobId={p.jobId} canRun={edit} label="Reassess" />}</div>
      </Panel>}
      <Panel title="Activity">
        {edit && <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); go(() => addNote(p.tenantId, p.controlId, note), 'Note added.', () => setNote('')); }}><input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Write a note" className={fieldClass} /><Button type="submit" disabled={pending || !note.trim()}>Add</Button></form>}
        {p.events.length ? <ol className="space-y-3">{p.events.map((e) => <li key={e.id} className="text-sm"><p className="break-words">{e.body}</p><p className="text-xs text-ink-3">{e.actor}, {e.at}</p></li>)}</ol> : <p className="text-sm text-ink-3">No activity yet.</p>}
      </Panel>
      {!edit && p.demo && <Notice>Switch to an analyst or admin in the account menu to try the workflow.</Notice>}
    </aside>
  );
}
