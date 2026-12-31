import { viaGroup } from './access';
import { leaverPlan, type LeaverStep } from './access-person';
import { GLOBAL_ADMIN } from './controls/helpers';
import { accountScript } from './scripts';
import { takeover } from './takeover';
import type { DatasetKey, DatasetMap, Datasets } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
const some = (names: string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''}`;

export type PlanKind = 'leave' | 'taken';
export interface AccountPlan {
  /** The checklist as plain text, for a ticket or a message. */
  text: string;
  /** null when running it could lock everyone out. blocked then says why. */
  script: string | null; blocked: string | null;
  does: string[]; byHand: string[];
}

/** The plan for one account in a form that can leave Lantern: a checklist, and a script to review for the parts a script can do. */
export function accountPlan(d: Datasets, id: string, kind: PlanKind, now: Date, inactiveDays: number): AccountPlan | null {
  const plan = kind === 'leave' ? leaverPlan(d, id) : takeover(d, id, now, inactiveDays); if (!plan) return null;
  const raw = id.slice(id.indexOf(':') + 1), users = read(d, 'users') ?? [], u = users.find((x) => x.id === raw)!, active = new Set(users.filter((x) => x.accountEnabled).map((x) => x.id)), assignments = read(d, 'roleAssignments');
  const mine = (assignments ?? []).filter((r) => r.principalId === raw), direct = mine.filter((r) => !viaGroup(r, assignments!)), inherited = mine.filter((r) => viaGroup(r, assignments!));
  const lastAdmin = u.accountEnabled && mine.some((r) => r.roleId === GLOBAL_ADMIN && r.scope === '/') && !assignments!.some((r) => r.roleId === GLOBAL_ADMIN && r.scope === '/' && r.principalType === 'user' && r.principalId !== raw && active.has(r.principalId));
  const blocked = !assignments ? 'Roles could not be read, so Lantern cannot tell if this is the only Global Administrator. Do it by hand.' : lastAdmin ? 'This is the only active Global Administrator that Lantern can see. Give the role to another account and run a new assessment first.' : null;

  const groups = (read(d, 'groups') ?? []).filter((g) => g.ownerIds?.includes(raw) || g.memberIds?.includes(raw)), alone = groups.filter((g) => g.ownerIds?.includes(raw) && !g.ownerIds.some((o) => o !== raw && active.has(o)));
  // After a takeover the memberships stay. The person gets the account back, and they show what was within reach.
  const leave = kind === 'leave' ? groups.filter((g) => !alone.includes(g)).map((g) => ({ group: g.id, owner: !!g.ownerIds?.includes(raw), member: !!g.memberIds?.includes(raw) })) : [], roles = [...new Map(direct.map((r) => [r.roleId, r.roleName]))];
  const does = [...(u.accountEnabled ? ['Turns off the account in Entra ID'] : []), 'Ends its sessions', ...(roles.length ? [`Removes ${roles.length === 1 ? 'the role' : 'the roles'} ${some(roles.map((r) => r[1]))}`] : []), ...(leave.length ? [`Removes the account from ${leave.length} ${leave.length === 1 ? 'team or group' : 'teams and groups'}`] : []), ...(kind === 'taken' ? ['Lists its sign-in methods and the applications it approved, for you to check'] : [])];
  const byHand = [...(u.onPremisesSyncEnabled ? ['Turn off the account in your local Active Directory first. The next sync can otherwise turn it on again'] : []), ...(kind === 'leave' && alone.length ? [`Choose a new owner for ${some(alone.map((g) => g.displayName))}. The account stays there until then`] : []),
    ...(inherited.length ? [`Remove it from the groups that give the role ${some([...new Set(inherited.map((r) => r.roleName))])}`] : []), kind === 'leave' ? 'The mailbox, OneDrive, licences and sign-in policies' : 'A new password, the mailbox rules and everything else in the list'];
  return { text: checklistText(`${kind === 'leave' ? 'When someone leaves' : 'If the account is taken over'}: ${u.displayName} (${u.userPrincipalName})`, plan.steps, plan.gaps, now), script: blocked || !assignments ? null : accountScript({ user: raw, turnOff: u.accountEnabled, roles: roles.map((r) => r[0]), groups: leave, inspect: kind === 'taken' }), blocked, does, byHand };
}

/** A plan as plain text, with boxes to tick. */
export function checklistText(title: string, steps: LeaverStep[], gaps: string[], now: Date): string {
  const lines = [title, `Based on the assessment from ${now.toISOString().slice(0, 10)}`, ''];
  if (gaps.length) lines.push('Not complete:', ...gaps.map((g) => `- ${g}`), '');
  steps.forEach((s, i) => lines.push(`[ ] ${i + 1}. ${s.title}${s.urgent ? ' (first)' : ''}`, `    ${s.why}`, ...s.items.map((x) => `    [ ] ${x.name}${x.detail ? ` (${x.detail})` : ''}`)));
  return `${lines.join('\n')}\n`;
}
