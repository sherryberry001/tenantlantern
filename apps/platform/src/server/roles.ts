import type { Tone } from '@lantern/ui';
import type { Role, WorkStatus } from '@/db/schema';

export const ROLES: Role[] = ['viewer', 'analyst', 'admin', 'owner'];
export const ROLE_LABEL: Record<Role, string> = { viewer: 'Viewer', analyst: 'Analyst', admin: 'Admin', owner: 'Owner' };
export const atLeast = (role: Role, min: Role) => ROLES.indexOf(role) >= ROLES.indexOf(min);

export const WORK_LABEL: Record<WorkStatus, string> = { open: 'Open', in_progress: 'In progress', awaiting_approval: 'Awaiting approval', approved: 'Approved', resolved: 'Resolved', risk_accepted: 'Risk accepted', false_positive: 'False positive' };
/** Lives here and not in a client component, since a server component cannot read values from one. */
export const WORK_TONE: Record<WorkStatus, Tone> = { open: 'muted', in_progress: 'low', awaiting_approval: 'medium', approved: 'accent', resolved: 'good', risk_accepted: 'high', false_positive: 'muted' };

export interface Transition { to: WorkStatus; label: string; min: Role; reason?: boolean; until?: boolean; notRequester?: boolean }
/** Resolved is missing on purpose. Only a new assessment that passes can resolve a finding. */
export const TRANSITIONS: Record<WorkStatus, Transition[]> = {
  open: [{ to: 'in_progress', label: 'Start work', min: 'analyst' }, { to: 'risk_accepted', label: 'Accept risk', min: 'admin', reason: true, until: true }, { to: 'false_positive', label: 'Mark false positive', min: 'admin', reason: true }],
  in_progress: [{ to: 'awaiting_approval', label: 'Request approval', min: 'analyst', reason: true }, { to: 'open', label: 'Stop work', min: 'analyst' }, { to: 'risk_accepted', label: 'Accept risk', min: 'admin', reason: true, until: true }],
  awaiting_approval: [{ to: 'approved', label: 'Approve change', min: 'admin', notRequester: true }, { to: 'in_progress', label: 'Send back', min: 'admin', reason: true }],
  approved: [{ to: 'in_progress', label: 'Reopen work', min: 'analyst' }],
  resolved: [{ to: 'open', label: 'Reopen', min: 'analyst', reason: true }],
  risk_accepted: [{ to: 'open', label: 'Withdraw acceptance', min: 'admin', reason: true }],
  false_positive: [{ to: 'open', label: 'Reopen', min: 'analyst', reason: true }],
};
export interface TransitionInput { from: WorkStatus; to: WorkStatus; role: Role; userId: string; requestedBy: string | null; reason?: string; until?: string; today: string }
export function checkTransition(i: TransitionInput): { ok: true } | { ok: false; error: string } {
  const t = TRANSITIONS[i.from].find((x) => x.to === i.to);
  if (!t) return { ok: false, error: `A finding cannot go from ${WORK_LABEL[i.from].toLowerCase()} to ${WORK_LABEL[i.to].toLowerCase()}.` };
  if (!atLeast(i.role, t.min)) return { ok: false, error: `This needs the ${ROLE_LABEL[t.min]} role.` };
  if (t.notRequester && i.requestedBy === i.userId) return { ok: false, error: 'Someone other than the requester has to approve.' };
  if (t.reason && (i.reason ?? '').trim().length < 5) return { ok: false, error: 'Write a short reason.' };
  if (t.until && !(i.until && i.until > i.today)) return { ok: false, error: 'Choose a review date in the future.' };
  return { ok: true };
}
