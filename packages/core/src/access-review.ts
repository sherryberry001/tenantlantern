import { daysSince, isInactive } from './controls/helpers';
import { toCsv } from './reports';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser, M365Group } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
const id = (u: DirectoryUser) => `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const some = (names: string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ' and more' : ''}`;

export interface ReviewPerson { id: string; start: string | null; name: string; email: string; type: 'Person' | 'Guest' | 'Unknown'; access: 'Owner' | 'Member'; check: string[] }
export interface ReviewSpace { id: string; name: string; type: 'Team' | 'Group'; public: boolean; people: ReviewPerson[]; toCheck: number }
export interface OwnerReview { owner: { id: string; name: string; email: string }; spaces: ReviewSpace[]; gaps: string[] }
export interface ReviewOwner { id: string; name: string; email: string; guest: boolean; spaces: number; people: number; toCheck: number }
export interface ReviewOverview { owners: ReviewOwner[]; unowned: { id: string; name: string; people: number }[]; gaps: string[] }

/** Why a membership deserves a question. Only recorded facts, and no reason is never a sign that the access is needed. */
function reasons(u: DirectoryUser, now: Date, inactiveDays: number): string[] {
  const out: string[] = [];
  if (!u.accountEnabled) out.push('Account turned off');
  if (u.userType === 'Guest') out.push(u.externalUserState === 'PendingAcceptance' ? 'Guest who never accepted the invitation' : 'Guest from outside');
  if (u.accountEnabled && u.externalUserState !== 'PendingAcceptance' && isInactive(u, now, inactiveDays)) { const n = daysSince(u.lastSignIn, now); out.push(n === null ? 'No recorded sign-in' : `Not signed in for ${n} days`); }
  return out;
}

function reviewer(d: Datasets, now: Date, inactiveDays: number) {
  const users = new Map((read(d, 'users') ?? []).map((u) => [u.id, u])), checks = new Map<string, string[]>();
  const check = (u: DirectoryUser) => { let x = checks.get(u.id); if (!x) checks.set(u.id, (x = reasons(u, now, inactiveDays))); return x; };
  /** Everyone else with access. The owner does not review their own membership. */
  const people = (g: M365Group, owner: string): ReviewPerson[] => {
    const owners = new Set(g.ownerIds ?? []);
    return [...new Set([...owners, ...(g.memberIds ?? [])])].filter((x) => x !== owner).map((x): ReviewPerson => {
      const u = users.get(x), access = owners.has(x) ? 'Owner' : 'Member';
      return u ? { id: x, start: id(u), name: u.displayName, email: u.userPrincipalName, type: u.userType === 'Guest' ? 'Guest' : 'Person', access, check: check(u) } : { id: x, start: null, name: 'Account not in the user list', email: x, type: 'Unknown', access, check: ['Lantern could not read this account'] };
    }).sort((a, b) => b.check.length - a.check.length || byName(a, b));
  };
  return { users, people };
}
/** Sign-in activity can be missing for the whole tenant. Then nobody is shown as inactive, and that has to be said. */
const activityGap = (d: Datasets) => { const u = read(d, 'users') ?? []; return u.length && u.every((x) => x.lastSignIn === undefined) ? ['Sign-in activity could not be read, so people who no longer sign in are not marked.'] : []; };

/** Who can be asked to review what, and the teams where there is nobody to ask. null when users or groups could not be read. */
export function reviewOverview(d: Datasets, now: Date, inactiveDays: number): ReviewOverview | null {
  const groups = read(d, 'groups'); if (!groups || !read(d, 'users')) return null;
  const { users, people } = reviewer(d, now, inactiveDays), owners = new Map<string, ReviewOwner & { who: Set<string> }>(), unowned: ReviewOverview['unowned'] = [], unread: string[] = [], unknown: string[] = [];
  for (const g of groups) {
    if (!g.ownerIds || !g.memberIds) unread.push(g.displayName);
    if (!g.ownerIds) continue;
    const active = g.ownerIds.flatMap((x) => { const u = users.get(x); return u?.accountEnabled ? [u] : []; });
    if (!active.length) { if (g.ownerIds.every((x) => users.has(x))) unowned.push({ id: `group:${g.id}`, name: g.displayName, people: g.memberCount }); else unknown.push(g.displayName); }
    for (const u of active) {
      const o = owners.get(u.id) ?? { id: id(u), name: u.displayName, email: u.userPrincipalName, guest: u.userType === 'Guest', spaces: 0, people: 0, toCheck: 0, who: new Set<string>() };
      o.spaces++; for (const p of people(g, u.id)) { o.who.add(p.id); if (p.check.length) o.toCheck++; } owners.set(u.id, o);
    }
  }
  const gaps = activityGap(d);
  if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (unread.length) gaps.push(`The members or owners of these could not be read: ${some(unread)}.`);
  if (unknown.length) gaps.push(`The owners of these are not in the user list: ${some(unknown)}.`);
  return { owners: [...owners.values()].map(({ who, ...o }) => ({ ...o, people: who.size })).sort((a, b) => b.toCheck - a.toCheck || b.spaces - a.spaces || byName(a, b)), unowned: unowned.sort((a, b) => b.people - a.people || byName(a, b)), gaps };
}

/** The list one owner has to answer. null when the person does not own anything, or cannot sign in. */
export function ownerReview(d: Datasets, owner: string, now: Date, inactiveDays: number): OwnerReview | null {
  const groups = read(d, 'groups'), { users, people } = reviewer(d, now, inactiveDays), raw = owner.slice(owner.indexOf(':') + 1), u = users.get(raw);
  if (!groups || !u?.accountEnabled || id(u) !== owner) return null;
  const mine = groups.filter((g) => g.ownerIds?.includes(raw)); if (!mine.length) return null;
  const unread = mine.filter((g) => !g.memberIds).map((g) => g.displayName), gaps = activityGap(d);
  if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (unread.length) gaps.push(`Only the owners are listed for these, since the members could not be read: ${some(unread)}.`);
  return { owner: { id: owner, name: u.displayName, email: u.userPrincipalName }, gaps, spaces: mine.map((g): ReviewSpace => { const p = people(g, raw); return { id: `group:${g.id}`, name: g.displayName, type: g.isTeam ? 'Team' : 'Group', public: g.visibility === 'Public', people: p, toCheck: p.filter((x) => x.check.length).length }; }).sort((a, b) => b.toCheck - a.toCheck || byName(a, b)) };
}

/** One row per person and team, with empty cells for the answer. */
export const reviewToCsv = (r: OwnerReview) => toCsv([['Team or group', 'Name', 'Account', 'Type', 'Access', 'Worth a question', 'Keep (yes or no)', 'Comment'], ...r.spaces.flatMap((s) => s.people.map((p) => [s.name, p.name, p.email, p.type, p.access, p.check.join('. '), '', '']))]);

/** A short text the administrator can send together with the list. */
export function reviewMessage(r: OwnerReview, date: string): string {
  const n = r.spaces.length;
  return [`Hi ${r.owner.name},`, '', `You own ${n === 1 ? `"${r.spaces[0]!.name}"` : `${n} teams and groups`} in Microsoft 365. Please check who has access.`, '', 'Open the attached list. For each person, write yes in "Keep" if they still need access, and no if they do not. The column "Worth a question" shows where to look first.', '', `The list shows the access on ${date}. Nothing changes until we have your answer. Please send the list back to me.`, ''].join('\n');
}
