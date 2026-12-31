import { viaGroup } from './access';
import { ACCOUNT_KINDS } from './account-kinds';
import { daysSince, GLOBAL_ADMIN, isInactive, isPrivileged, n, SYNC_ROLE } from './controls/helpers';
import { emergencyAccess } from './emergency-access';
import { deadRolesScript } from './scripts';
import { sharedAdmins } from './shared-admins';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
/** Exchange Online Plan 1, Plan 2 and Kiosk. */
export const MAILBOX = /^EXCHANGE_[SBL]_(STANDARD|ENTERPRISE|DESKLESS)/;
export type RoleAdvice = 'Remove now' | 'Ask first' | 'Smaller role' | 'Own admin account' | 'Emergency' | 'Nothing to do';
export const ROLE_ADVICE: RoleAdvice[] = ['Remove now', 'Ask first', 'Smaller role', 'Own admin account', 'Emergency', 'Nothing to do'];
export interface RoleReviewRow { id: string; start: string; name: string; email: string; roles: string[]; advice: RoleAdvice; why: string; synced: boolean; last: string | null | undefined }
export interface RoleReview { rows: RoleReviewRow[]; count: Record<RoleAdvice, number>; globals: number; /** Accounts that cannot use their roles, and a script that checks that once more before it removes them. */ script: string | null; scripted: number; gaps: string[] }

/** One piece of advice for each person with a powerful role, the most urgent one. null when users or roles could not be read. */
export function roleReview(d: Datasets, now: Date, inactiveDays: number): RoleReview | null {
  const users = read(d, 'users'), all = read(d, 'roleAssignments'); if (!users || !all) return null;
  const held = new Map<string, typeof all>(); for (const r of all) held.set(r.principalId, [...(held.get(r.principalId) ?? []), r]);
  const mail = new Set((read(d, 'skus') ?? []).filter((s) => s.servicePlans.some((p) => MAILBOX.test(p))).map((s) => s.skuId)), emergency = new Set(emergencyAccess(d, now)?.accounts.map((a) => a.id)), shared = new Set(sharedAdmins(d, now)?.rows.filter((r) => !r.marked).map((r) => r.id)), gaps: string[] = [], dead: string[] = [];
  const advise = (u: DirectoryUser, mine: typeof all): [RoleAdvice, string] => {
    const age = daysSince(u.createdDateTime, now) ?? 0, seen = daysSince(u.lastSignIn, now), guest = u.userType === 'Guest', groups = [...new Set(mine.flatMap((r) => viaGroup(r, all)?.principalName ?? []))], through = groups.length ? `. The role comes through ${groups.join(', ')}, so take the person out of that group` : '';
    if (u.kind === 'emergency') return ['Emergency', 'Marked as an emergency account. What is missing is listed above'];
    if (!u.accountEnabled) return ['Remove now', `The account is turned off, but the roles come back if someone turns it on${through}`];
    if (u.externalUserState === 'PendingAcceptance') return ['Remove now', `Invited ${n(age, 'day')} ago and never accepted. Whoever opens the invitation gets the role${through}`];
    if (shared.has(u.id)) return ['Ask first', 'The name is not a person. If several people use it, the log cannot say who did what'];
    if (emergency.has(u.id)) return ['Emergency', 'Looks like an emergency account. Mark it if it is one. If not, go through it like the others'];
    if (mine.some((r) => r.roleId === SYNC_ROLE)) return ['Nothing to do', 'Syncs your local Active Directory'];
    if (guest) return ['Ask first', `An administrator from another organisation, whose sign-in you do not control${through}`];
    if (u.kind) return ['Ask first', `It is ${ACCOUNT_KINDS[u.kind].is}. Ask why it needs a role`];
    if (isInactive(u, now, inactiveDays)) return ['Ask first', `${seen === null ? 'No sign-in is recorded' : `Not signed in for ${n(seen, 'day')}`}. If nobody uses it, the role can go${through}`];
    const whole = mine.filter((r) => r.scope === '/'), global = whole.some((r) => r.roleId === GLOBAL_ADMIN), other = [...new Set(whole.filter((r) => r.roleId !== GLOBAL_ADMIN && isPrivileged(r.roleId)).map((r) => r.roleName))].sort();
    if (global && other.length) return ['Smaller role', `Is also ${other.join(', ')}. If that covers the job, Global Administrator can go`];
    if (u.assignedSkuIds.some((s) => mail.has(s))) return ['Own admin account', 'Has a licence with a mailbox, so it is probably used for daily work too'];
    return ['Nothing to do', u.lastSignIn === undefined ? 'Nothing found. Sign-in activity could not be read' : 'Nothing found'];
  };
  const rows = users.flatMap((u): RoleReviewRow[] => {
    const mine = held.get(u.id); if (!mine?.some((r) => isPrivileged(r.roleId))) return [];
    const [advice, why] = advise(u, mine); if (advice === 'Remove now' && mine.some((r) => !viaGroup(r, all))) dead.push(u.id);
    return [{ id: u.id, start: `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`, name: u.displayName, email: u.userPrincipalName, roles: [...new Set(mine.map((r) => r.roleName))].sort(), advice, why, synced: u.onPremisesSyncEnabled, last: u.lastSignIn }];
  });
  const rank = (r: RoleReviewRow) => ROLE_ADVICE.indexOf(r.advice), isGlobal = (r: RoleReviewRow) => held.get(r.id)!.some((x) => x.roleId === GLOBAL_ADMIN);
  rows.sort((a, b) => rank(a) - rank(b) || Number(isGlobal(b)) - Number(isGlobal(a)) || b.roles.length - a.roles.length || a.name.localeCompare(b.name));
  if (d.roleAssignments.status === 'partial') gaps.push('Not all admin roles could be read, so someone can be missing here.');
  if (d.users.status === 'partial') gaps.push('Not everything about users could be read, so the advice can be wrong for some.');
  const count = Object.fromEntries(ROLE_ADVICE.map((a) => [a, rows.filter((r) => r.advice === a).length])) as Record<RoleAdvice, number>, script = deadRolesScript(dead);
  return { rows, count, globals: rows.filter(isGlobal).length, script, scripted: script ? dead.length : 0, gaps };
}
