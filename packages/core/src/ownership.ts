import { ACCOUNT_KINDS } from './account-kinds';
import { daysSince, isInactive, n } from './controls/helpers';
import { addOwnersScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
/** Someone who already owns this many has enough. */
const ENOUGH = 8, SUGGEST = 3;

export interface OwnerCandidate { id: string; name: string; email: string; why: string }
export interface OwnerRow { id: string; name: string; type: 'Team' | 'Group'; members: number; state: 'Nobody' | 'One person'; /** Who is left, or what happened to the owners. */ owners: string; suggested: OwnerCandidate[] }
export interface LonelyOwner { id: string; name: string; email: string; spaces: string[]; message: string }
export interface Ownership { rows: OwnerRow[]; total: number; /** Two or more owners on paper, but fewer who are still active. */ hidden: number; alone: LonelyOwner[]; script: string | null; scripted: number; gaps: string[] }

/** Teams and groups with fewer than two owners who are still around. null when users or groups could not be read. */
export function ownership(d: Datasets, now: Date, inactiveDays: number): Ownership | null {
  const all = read(d, 'users'), groups = read(d, 'groups'); if (!all || !groups) return null;
  const users = new Map(all.map((u) => [u.id, u])), known = groups.filter((g) => g.ownerIds), owns = new Map<string, number>(), gaps: string[] = [];
  for (const g of known) for (const o of g.ownerIds!) owns.set(o, (owns.get(o) ?? 0) + 1);
  /** Why the owner does not count, or null when they do. Unknown activity is not a reason. */
  const lost = (id: string): string | null => {
    const u = users.get(id); if (!u) return d.users.status === 'ok' ? 'is gone' : null;
    return !u.accountEnabled ? 'is turned off' : u.externalUserState === 'PendingAcceptance' ? 'has not accepted the invitation' : isInactive(u, now, inactiveDays) ? `has not signed in for ${inactiveDays} days` : u.kind ? `is ${ACCOUNT_KINDS[u.kind].is}` : null;
  };
  const planned = new Map<string, number>(), load = (u: DirectoryUser) => (owns.get(u.id) ?? 0) + (planned.get(u.id) ?? 0);
  const suits = (u: DirectoryUser | undefined): u is DirectoryUser => !!u && !u.kind && u.accountEnabled && u.userType === 'Member' && !!u.lastSignIn && !isInactive(u, now, inactiveDays) && load(u) < ENOUGH;
  const alone = new Map<string, OwnerRow[]>(); let hidden = 0;
  const rows = known.flatMap((g): OwnerRow[] => {
    const ids = [...new Set(g.ownerIds!)], here = ids.filter((o) => !lost(o)); if (here.length >= 2) return [];
    if (ids.length >= 2) hidden++;
    const name = (id: string) => users.get(id)?.displayName ?? 'An account that is not in the list', gone = ids.filter((o) => lost(o)).map((o) => `${name(o)} ${lost(o)}`);
    const row: OwnerRow = { id: g.id, name: g.displayName, type: g.isTeam ? 'Team' : 'Group', members: g.memberCount, state: here.length ? 'One person' : 'Nobody', owners: [...here.map(name), ...gone].join('. ') || 'No owner', suggested: [] };
    if (here[0]) alone.set(here[0], [...(alone.get(here[0]) ?? []), row]);
    return [row];
  }).sort((a, b) => Number(a.state !== 'Nobody') - Number(b.state !== 'Nobody') || b.members - a.members || a.name.localeCompare(b.name));
  // People who know the job come first, then those with the least to do. Every first choice adds to that, so one person does not get it all.
  const byId = new Map(known.map((g) => [g.id, g]));
  for (const row of rows) {
    const g = byId.get(row.id)!;
    row.suggested = [...new Set(g.memberIds ?? [])].filter((m) => !g.ownerIds!.includes(m)).map((m) => users.get(m)).filter(suits)
      .sort((a, b) => Number((owns.get(b.id) ?? 0) > 0) - Number((owns.get(a.id) ?? 0) > 0) || load(a) - load(b) || b.lastSignIn!.localeCompare(a.lastSignIn!) || a.displayName.localeCompare(b.displayName)).slice(0, SUGGEST)
      .map((u): OwnerCandidate => { const other = owns.get(u.id) ?? 0, days = Math.max(0, daysSince(u.lastSignIn, now)!); return { id: u.id, name: u.displayName, email: u.userPrincipalName, why: other ? `owns ${n(other, 'other', 'others')}` : days ? `signed in ${n(days, 'day')} ago` : 'signed in today' }; });
    const first = row.suggested[0]; if (first) planned.set(first.id, (planned.get(first.id) ?? 0) + 1);
  }
  const unread = groups.length - known.length;
  if (unread) gaps.push(`The owners of ${n(unread, 'group')} could not be read, so ${unread === 1 ? 'it is' : 'they are'} missing here.`);
  if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (all.length && all.every((u) => u.lastSignIn === undefined)) gaps.push('Sign-in activity could not be read. Owners who have stopped signing in still count, and nobody can be suggested.');
  const pick = rows.flatMap((r) => (r.suggested[0] ? [{ group: r.id, user: r.suggested[0].id }] : [])), script = addOwnersScript(pick);
  return {
    rows, total: known.length, hidden, script, scripted: script ? pick.length : 0, gaps,
    alone: [...alone].map(([id, r]) => { const u = users.get(id); return { id, name: u?.displayName ?? id, email: u?.userPrincipalName ?? '', spaces: r.map((x) => x.name), message: letter(u?.displayName ?? '', r) }; }).sort((a, b) => b.spaces.length - a.spaces.length || a.name.localeCompare(b.name)),
  };
}
const letter = (name: string, rows: OwnerRow[]) => [`Hi ${name},`.replace(' ,', ','), '', `You are the only active owner of ${rows.length === 1 ? 'this team or group' : 'these teams and groups'} in Microsoft 365. If you are away or change jobs, nobody can let people in or remove them.`, '',
  ...rows.map((r) => `- ${r.name}${r.suggested.length ? `. Perhaps ${r.suggested.map((s) => s.name).join(', ').replace(/, ([^,]*)$/, ' or $1')}` : ''}`), '', 'Please ask one more person in each to be an owner, and add them under Manage team, or tell me who it should be. If something is no longer needed, tell me that instead.', ''].join('\n');
