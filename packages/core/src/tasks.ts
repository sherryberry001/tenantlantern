import { isSettled } from './briefing';
import { CONTROL_BY_ID } from './controls';
import { SEVERITY_WEIGHT } from './scoring';
import type { ControlResult, Severity } from './types';

/** One work item in one tenant. Each tenant is read on its own, and the lists are only put together here. */
export interface TaskInput { tenantId: string; tenant: string; controlId: string; status: string; assigneeId: string | null; requestedBy: string | null; dueDate: string | null; acceptedUntil: string | null; result: Pick<ControlResult, 'status' | 'summary'> | null }
export const TASK_GROUPS = ['approve', 'late', 'week', 'later', 'undated', 'waiting', 'nobody'] as const;
export type TaskGroup = (typeof TASK_GROUPS)[number];
export interface Task extends TaskInput { group: TaskGroup; title: string; severity: Severity; /** Days until it is due. Negative is late. */ days: number | null; /** What is wrong now, from the latest assessment. */ now: string }

/** What one person has to do, in every tenant they can open. Approvals come first, since somebody else is waiting for them. */
export function tasksFor(me: { id: string; canApprove: boolean }, items: TaskInput[], today: string): Task[] {
  const out: Task[] = [];
  for (const w of items) {
    const c = CONTROL_BY_ID.get(w.controlId); if (!c || w.status === 'resolved' || isSettled(w, today)) continue;
    const days = w.dueDate ? Math.round((Date.parse(w.dueDate) - Date.parse(today)) / 86_400_000) : null, mine = w.assigneeId === me.id;
    // Nobody can approve what they asked for themselves.
    const group: TaskGroup | null = w.status === 'awaiting_approval' && me.canApprove && w.requestedBy !== me.id ? 'approve' : mine ? (w.status === 'awaiting_approval' ? 'waiting' : days === null ? 'undated' : days < 0 ? 'late' : days <= 7 ? 'week' : 'later') : !w.assigneeId && days !== null ? 'nobody' : null;
    if (!group) continue;
    out.push({ ...w, group, days, title: c.remediation.summary, severity: c.severity, now: !w.result ? 'Not assessed yet.' : w.result.status === 'PASS' ? 'It passed in the latest assessment.' : w.result.summary });
  }
  return out.sort((a, b) => TASK_GROUPS.indexOf(a.group) - TASK_GROUPS.indexOf(b.group) || (a.days ?? 1e6) - (b.days ?? 1e6) || SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity] || a.tenant.localeCompare(b.tenant) || a.controlId.localeCompare(b.controlId));
}
