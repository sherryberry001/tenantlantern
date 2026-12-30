'use client';
import { Button, cn, fieldClass, Panel } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState, useTransition } from 'react';
import { deleteData, resetDemo, type Result, retryJob, saveAssessmentSettings, saveNotifications, saveRetention, saveSchedule, saveTiers, saveWorkspace, setAccess, setTheme } from '@/server/actions';
import { toast } from './toast';

function useSave() {
  const router = useRouter(), [pending, start] = useTransition();
  return { pending, save: (fn: () => Promise<Result | void>, ok = 'Saved.') => start(async () => { const r = await fn(); toast(r?.error ?? ok, r?.error ? 'error' : 'info'); router.refresh(); }) };
}
const Check = ({ label, note, ...p }: { label: ReactNode; note?: ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) => <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" checked={p.checked} disabled={p.disabled} onChange={(e) => p.onChange(e.target.checked)} className="mt-0.5 size-4 accent-accent-fill" /><span><span className="font-medium">{label}</span>{note && <span className="block text-ink-2">{note}</span>}</span></label>;

export function RetryButton({ tenantId, jobId }: { tenantId: string; jobId: string }) { const { pending, save } = useSave(); return <Button disabled={pending} onClick={() => save(() => retryJob(tenantId, jobId), 'Queued again.')}>Retry</Button>; }
export function AutomationForm(p: { tenantId: string; canEdit: boolean; cadence: string; enabled: boolean; next: string | null; notify: { newFindings: boolean; accessChanges: boolean; expiringCredentials: boolean; failedJobs: boolean } }) {
  const { pending, save } = useSave(), [cadence, setCadence] = useState(p.cadence), [on, setOn] = useState(p.enabled), [n, setN] = useState(p.notify);
  return <div className="space-y-4">
    <Panel title="Schedule" note={p.next ? `Next run ${p.next}` : 'No run is planned'}><div className="space-y-3"><Check label="Assess on a schedule" checked={on} disabled={!p.canEdit} onChange={setOn} /><label className="block text-xs text-ink-2">How often<select value={cadence} disabled={!p.canEdit || !on} onChange={(e) => setCadence(e.target.value)} className={cn(fieldClass, 'mt-1')}><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option></select></label>{p.canEdit ? <Button disabled={pending} onClick={() => save(() => saveSchedule(p.tenantId, cadence, on))}>Save schedule</Button> : <p className="text-sm text-ink-3">Changing this needs the admin role.</p>}</div></Panel>
    <Panel title="Notifications" note="Shown in Lantern. E-mail and Teams are not supported yet."><div className="space-y-3"><Check label="New or worse findings" checked={n.newFindings} disabled={!p.canEdit} onChange={(v) => setN({ ...n, newFindings: v })} /><Check label="Access changes to look at first" checked={n.accessChanges} disabled={!p.canEdit} onChange={(v) => setN({ ...n, accessChanges: v })} /><Check label="Application credentials that expire soon" checked={n.expiringCredentials} disabled={!p.canEdit} onChange={(v) => setN({ ...n, expiringCredentials: v })} /><Check label="Assessments that fail" checked={n.failedJobs} disabled={!p.canEdit} onChange={(v) => setN({ ...n, failedJobs: v })} />{p.canEdit && <Button disabled={pending} onClick={() => save(() => saveNotifications(p.tenantId, n))}>Save notifications</Button>}</div></Panel>
  </div>;
}
const FIELDS = [['inactiveUserDays', 'Accounts are inactive after', 'days'], ['inactiveSiteDays', 'Sites are inactive after', 'days'], ['credentialWarningDays', 'Warn before credentials expire', 'days'], ['maxGlobalAdmins', 'Most Global Administrators allowed', 'people']] as const;
export function LimitsForm({ tenantId, values, canEdit }: { tenantId: string; values: Record<string, number>; canEdit: boolean }) {
  const { pending, save } = useSave();
  return <Panel title="Assessment limits" note="Used from the next assessment."><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; save(() => saveAssessmentSettings(tenantId, f)); }}>{FIELDS.map(([k, l, u]) => <label key={k} className="flex items-center justify-between gap-3 text-sm">{l}<span className="flex items-center gap-2 text-ink-3"><input type="number" name={k} defaultValue={values[k]} disabled={!canEdit} className={cn(fieldClass, 'w-20 text-right')} /><span className="w-12">{u}</span></span></label>)}{canEdit && <Button type="submit" disabled={pending}>Save limits</Button>}</form></Panel>;
}
export function TiersForm({ tenantId, tiers, options, disabled, note }: { tenantId: string; tiers: string[]; options: { key: string; label: string; description: string }[]; disabled: boolean; note?: string }) {
  const { pending, save } = useSave(), [on, setOn] = useState(new Set(tiers));
  return <Panel title="Data collection" note={note}><div className="space-y-3">{options.map((o) => <Check key={o.key} label={o.label} note={o.description} checked={on.has(o.key)} disabled={disabled || o.key === 'core'} onChange={(v) => setOn((s) => { const x = new Set(s); if (v) x.add(o.key); else x.delete(o.key); return x; })} />)}{!disabled && <Button disabled={pending} onClick={() => save(() => saveTiers(tenantId, [...on]))}>Save data collection</Button>}</div></Panel>;
}
export function DataForm({ tenantId, name, days, canEdit, demo }: { tenantId: string; name: string; days: number | undefined; canEdit: boolean; demo: boolean }) {
  const { pending, save } = useSave(), [d, setD] = useState(days ? String(days) : ''), [confirm, setConfirm] = useState('');
  return <Panel title="Retention and deletion" note="Raw evidence is kept for the two latest assessments, and the list of changes for a year. Results are kept for trends.">
    {canEdit ? <><div className="flex items-end gap-2"><label className="flex-1 text-xs text-ink-2">Delete assessments, access reviews and changes after (days, empty for never)<input type="number" min={30} value={d} onChange={(e) => setD(e.target.value)} className={cn(fieldClass, 'mt-1')} /></label><Button disabled={pending} onClick={() => save(() => saveRetention(tenantId, d))}>Save</Button></div>
      <div className="mt-4 border-t pt-4"><label className="text-xs text-ink-2">Type <strong className="text-ink">{name}</strong> to delete data now. This cannot be undone.<input value={confirm} onChange={(e) => setConfirm(e.target.value)} className={cn(fieldClass, 'mt-1')} /></label><div className="mt-2 flex flex-wrap gap-2"><Button variant="danger" disabled={pending || confirm !== name} onClick={() => save(() => deleteData(tenantId, 'assessments', confirm), 'Assessments deleted.')}>Delete assessments</Button>{!demo && <Button variant="danger" disabled={pending || confirm !== name} onClick={() => save(() => deleteData(tenantId, 'tenant', confirm))}>Remove tenant from Lantern</Button>}</div></div></> : <p className="text-sm text-ink-2">Only owners can change this.</p>}
  </Panel>;
}
export function AccessForm({ tenantId, people, self, canEdit }: { tenantId: string; people: { id: string; name: string; email: string; role: string; access: boolean }[]; self: string; canEdit: boolean }) {
  const { pending, save } = useSave();
  return <Panel title="Access to this tenant" note="A role in the workspace gives no access until it is granted here."><ul className="space-y-3">{people.map((u) => <li key={u.id}><Check label={u.name} note={<>{u.email}, <span className="capitalize">{u.role}</span></>} checked={u.access} disabled={!canEdit || pending || u.id === self} onChange={(v) => save(() => setAccess(tenantId, u.id, v), v ? 'Access granted.' : 'Access removed.')} /></li>)}</ul></Panel>;
}
export function WorkspaceForm({ name, ai, canEdit, provider }: { name: string; ai: boolean; canEdit: boolean; provider: string }) {
  const { pending, save } = useSave(), [n, setN] = useState(name), [on, setOn] = useState(ai);
  return <Panel title="Workspace"><div className="space-y-4"><label className="block text-xs text-ink-2">Name<input value={n} disabled={!canEdit} maxLength={80} onChange={(e) => setN(e.target.value)} className={cn(fieldClass, 'mt-1')} /></label><Check label="Lantern AI" note={provider} checked={on} disabled={!canEdit} onChange={setOn} />{canEdit ? <Button disabled={pending} onClick={() => save(() => saveWorkspace(n, on))}>Save workspace</Button> : <p className="text-sm text-ink-3">Only owners can change this.</p>}</div></Panel>;
}
export function AppearanceForm({ theme }: { theme: 'light' | 'dark' }) {
  const { save } = useSave();
  return <Panel title="Appearance"><fieldset className="flex gap-2"><legend className="sr-only">Theme</legend>{(['dark', 'light'] as const).map((t) => <Button key={t} variant={theme === t ? 'primary' : 'secondary'} aria-pressed={theme === t} className="capitalize" onClick={() => save(() => setTheme(t), 'Theme changed.')}>{t}</Button>)}</fieldset></Panel>;
}
export function ResetDemo() { const { pending, save } = useSave(); return <Panel title="Demo data"><p className="mb-3 text-sm text-ink-2">Puts every demo tenant back to how it started. Changes you made in the demo are lost.</p><Button variant="danger" disabled={pending} onClick={() => save(resetDemo, 'The demo has been reset.')}>Reset demo</Button></Panel>; }
