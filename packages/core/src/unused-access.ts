import { ACCOUNT_KINDS } from './account-kinds';
import { daysSince, GLOBAL_ADMIN, isInactive, n } from './controls/helpers';
import { removalScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
const some = (names: string[]) => `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`;

export type UnusedReason = 'Turned off' | 'Never accepted' | 'Not signed in';
export interface UnusedAccount { id: string; name: string; email: string; type: 'Person' | 'Guest'; reason: UnusedReason; /** Last sign-in, or when the guest was invited. */ detail: string; roles: string[]; spaces: number; /** What has to be settled before the access goes. Empty means nothing was found, not that it is safe. */ first: string[] }
export interface QuietSpace { id: string; name: string; type: 'Team' | 'Group'; people: number }
export interface UnusedAccess { accounts: UnusedAccount[]; quiet: QuietSpace[]; /** Team memberships of the accounts with nothing to settle first. */ start: { accounts: number; memberships: number; script: string } | null; gaps: string[] }

/** Accounts that keep access nobody uses, and teams where nobody signs in. null when users could not be read. */
export function unusedAccess(d: Datasets, now: Date, inactiveDays: number): UnusedAccess | null {
  const all = read(d, 'users'); if (!all) return null;
  const users = new Map(all.map((u) => [u.id, u])), groups = read(d, 'groups') ?? [], assignments = read(d, 'roleAssignments') ?? [], gaps: string[] = [];
  const pending = (u: DirectoryUser) => u.userType === 'Guest' && u.externalUserState === 'PendingAcceptance';
  const why = (u: DirectoryUser): [UnusedReason, string] | null => {
    const days = daysSince(u.lastSignIn, now), seen = u.lastSignIn === undefined ? 'Not read' : days === null ? 'Not recorded' : `${n(days, 'day')} ago`;
    if (!u.accountEnabled) return ['Turned off', seen];
    if (pending(u)) { const age = daysSince(u.createdDateTime, now) ?? 0; return age >= inactiveDays ? ['Never accepted', `Invited ${n(age, 'day')} ago`] : null; }
    if (!isInactive(u, now, inactiveDays)) return null;
    return ['Not signed in', seen];
  };
  const holds = new Map<string, { roles: Map<string, string>; spaces: { group: string; user: string; owner: boolean; member: boolean }[]; alone: string[] }>();
  const of = (id: string) => { let x = holds.get(id); if (!x) holds.set(id, (x = { roles: new Map(), spaces: [], alone: [] })); return x; };
  for (const r of assignments) if (users.has(r.principalId)) of(r.principalId).roles.set(r.roleId, r.roleName);
  const quiet: QuietSpace[] = [];
  for (const g of groups) {
    const owners = new Set(g.ownerIds ?? []), members = new Set(g.memberIds ?? []), people = [...new Set([...owners, ...members])];
    for (const p of people) {
      const x = of(p); x.spaces.push({ group: g.id, user: p, owner: owners.has(p), member: members.has(p) });
      if (owners.has(p) && ![...owners].some((o) => o !== p && users.get(o)?.accountEnabled)) x.alone.push(g.displayName);
    }
    // Only when everyone in it is known. One person who could not be read may be the one who uses it.
    if (g.ownerIds && g.memberIds && people.length && people.every((p) => { const u = users.get(p); return u && (!u.accountEnabled || pending(u) || isInactive(u, now, inactiveDays)); })) quiet.push({ id: `group:${g.id}`, name: g.displayName, type: g.isTeam ? 'Team' : 'Group', people: people.length });
  }
  const accounts: UnusedAccount[] = [], ready: Parameters<typeof removalScript>[0] = []; let count = 0;
  for (const u of all) {
    const w = why(u), h = holds.get(u.id), guest = u.userType === 'Guest'; if (!w || (!h && !guest) || (u.kind === 'emergency' && u.accountEnabled)) continue;
    const first: string[] = [], roles = [...(h?.roles.values() ?? [])].sort();
    if (h?.alone.length) first.push(`No other active owner of ${some(h.alone)}. Choose one first`);
    if (u.accountEnabled && guest && roles.length) first.push('An outside account with an admin role. Remove the role first');
    else if (u.kind === 'emergency') first.push('Marked as an emergency account, but it is turned off. Turn it on, or remove the mark');
    else if (u.accountEnabled && u.kind && h?.roles.has(GLOBAL_ADMIN)) first.push(`It is ${ACCOUNT_KINDS[u.kind].is}. Remove the admin role first`);
    else if (u.kind === 'service') first.push('Used by a system. Ask whoever runs it before anything goes');
    else if (u.kind === 'shared') first.push('Shared by several people. It can be in use without sign-ins, like a shared mailbox');
    else if (u.accountEnabled && u.kind === 'test') first.push('A test account. Ask if the test is over');
    else if (u.accountEnabled && h?.roles.has(GLOBAL_ADMIN)) first.push('Is this your emergency account? Those are meant to be unused. If not, remove the role first');
    else if (u.accountEnabled && !guest) first.push(!u.lastSignIn ? 'Ask first. It can be a shared mailbox or used by a system' : (daysSince(u.lastSignIn, now) ?? 0) > 365 ? 'Ask first. Unused for more than a year' : 'Ask first. The person can be on leave');
    if (roles.length && !u.accountEnabled) first.push('Remove the roles too, so they do not come back with the account');
    accounts.push({ id: `${guest ? 'guest' : 'user'}:${u.id}`, name: u.displayName, email: u.userPrincipalName, type: guest ? 'Guest' : 'Person', reason: w[0], detail: w[1], roles, spaces: h?.spaces.length ?? 0, first });
    if (!first.length && h?.spaces.length) { count++; ready.push(...h.spaces); }
  }
  if (all.length && all.every((u) => u.lastSignIn === undefined)) gaps.push('Sign-in activity could not be read. Only accounts that are turned off or never accepted are listed.');
  if (d.users.status === 'partial') gaps.push('Not all users could be read, so some can be missing here.');
  if (!read(d, 'groups')) gaps.push('Teams and groups could not be read, so memberships are missing here.');
  else if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (!read(d, 'roleAssignments')) gaps.push('Admin roles could not be read, so roles are missing here.');
  else if (d.roleAssignments.status === 'partial') gaps.push('Not all admin roles could be read, so some can be missing here.');
  const unread = groups.filter((g) => !g.memberIds || !g.ownerIds).map((g) => g.displayName); if (unread.length) gaps.push(`The members or owners of these could not be read: ${some(unread)}.`);
  const by = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return {
    accounts: accounts.sort((a, b) => b.roles.length - a.roles.length || b.spaces - a.spaces || by(a, b)), quiet: quiet.sort((a, b) => b.people - a.people || by(a, b)), gaps,
    // Without the roles an administrator could look like an ordinary account, so there is no script then.
    start: ready.length && d.roleAssignments.status === 'ok' ? { accounts: count, memberships: ready.length, script: removalScript(ready, { title: 'Remove team access that nobody uses', note: 'Accounts that are turned off, and guests who do not sign in.' }) } : null,
  };
}
