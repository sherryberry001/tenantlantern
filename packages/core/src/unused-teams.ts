import { daysSince, isInactive, n } from './controls/helpers';
import { type Lang, tidyLetter } from './letters';
import { archiveScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, M365Group } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k]?.status) ? (d[k].data as DatasetMap[K] | null) : null);
const ENGAGE = /^Group for Answers in Viva Engage/i, EVERYONE = /^\s*All Company\s*$/i;

/** Groups that Viva Engage makes and looks after itself. */
export const madeByMicrosoft = (name: string) => ENGAGE.test(name) || EVERYONE.test(name);
/** What would stop working without the group: sign-in policies and admin roles that name it. */
export function groupUses(d: Datasets): (id: string) => string[] {
  const policies = read(d, 'caPolicies') ?? [], roles = (read(d, 'roleAssignments') ?? []).filter((r) => r.principalType === 'group');
  return (id) => [...policies.filter((p) => p.includeGroups.includes(id) || p.excludeGroups.includes(id)).map((p) => `the sign-in policy ${p.displayName}`), ...roles.filter((r) => r.principalId === id).map((r) => `the role ${r.roleName}`)];
}

export type TidyAdvice = 'Archive' | 'Probably empty' | 'Ask the owner' | 'Leave alone';
export const TIDY_ADVICE: TidyAdvice[] = ['Probably empty', 'Archive', 'Ask the owner', 'Leave alone'];
export interface TidyTeam { id: string; name: string; type: 'Team' | 'Group'; advice: TidyAdvice; why: string; /** The latest day with mail, files, chat or meetings. */ last: string | null; members: number; guests: number; files: number; storageBytes: number; owners: string[] }
export interface TidyAsk { id: string; name: string; teams: string[]; ids: string[]; message: string }
export interface TidyTeams { rows: TidyTeam[]; /** How many could be judged. */ known: number; unknown: number; storageBytes: number; days: number; asks: TidyAsk[]; script: string | null; scripted: number; gaps: string[] }

/** Teams and groups where nothing has happened for a long time. null when the groups or their activity could not be read. */
export function unusedTeams(d: Datasets, now: Date, settings: { inactiveSiteDays: number; inactiveUserDays: number }, lang: Lang = 'en'): TidyTeams | null {
  const groups = read(d, 'groups'), activity = read(d, 'groupActivity'), days = settings.inactiveSiteDays; if (!groups || !activity) return null;
  const users = read(d, 'users'), byId = new Map((users ?? []).map((u) => [u.id, u])), seen = new Map(activity.map((a) => [a.id, a])), policies = read(d, 'caPolicies'), roles = read(d, 'roleAssignments'), usesOf = groupUses(d), names = new Map<string, number>(), gaps: string[] = [];
  const same = (g: M365Group) => g.displayName.trim().toLowerCase(); for (const g of groups) names.set(same(g), (names.get(same(g)) ?? 0) + 1);
  const here = (id: string) => { const u = byId.get(id); return !!u && !u.kind && u.accountEnabled && u.userType === 'Member' && !isInactive(u, now, settings.inactiveUserDays); };
  const rows: TidyTeam[] = [], mine = new Map<string, TidyTeam[]>(); let unknown = 0;
  for (const g of groups) {
    const a = seen.get(g.id), age = daysSince(g.created, now); if (age !== null && age < days) continue; // Too new to be forgotten.
    // A team can be busy in the channels without a single file. Without that report nobody can say that it is quiet.
    const last = a ? [a.group, a.team].filter((x): x is string => !!x).sort().at(-1) ?? null : null, since = daysSince(last, now); if (since !== null && since < days) continue;
    if (!a || (g.isTeam && a.team === undefined) || (!last && age === null)) { unknown++; continue; }
    const uses = usesOf(g.id);
    const quiet = since === null ? `No activity recorded, and created ${years(age!)} ago` : `Last used ${years(since)} ago`, twin = names.get(same(g))! > 1 ? '. Another one has the same name' : '';
    const [advice, why]: [TidyAdvice, string] = ENGAGE.test(g.displayName) ? ['Leave alone', 'Made for Viva Engage. The name says that it must not be deleted'] : EVERYONE.test(g.displayName) ? ['Leave alone', 'Has the name of the group that Viva Engage makes for everyone'] : uses.length ? ['Leave alone', `Used by ${uses[0]}${uses.length > 1 ? ` and ${uses.length - 1} more` : ''}`] : !a.files ? ['Probably empty', `${quiet}, and there are no files${twin}`] : g.isTeam ? ['Archive', `${quiet}${twin}`] : ['Ask the owner', `${quiet}. A group cannot be archived, only kept or deleted${twin}`];
    const owners = [...new Set(g.ownerIds ?? [])].filter(here).sort((x, y) => byId.get(x)!.displayName.localeCompare(byId.get(y)!.displayName) || x.localeCompare(y));
    const row: TidyTeam = { id: g.id, name: g.displayName, type: g.isTeam ? 'Team' : 'Group', advice, why, last, members: g.memberCount, guests: g.guestIds.length, files: a.files, storageBytes: a.storageBytes, owners: owners.map((o) => byId.get(o)!.displayName) };
    rows.push(row); if (owners[0] && advice !== 'Leave alone') mine.set(owners[0], [...(mine.get(owners[0]) ?? []), row]);
  }
  rows.sort((a, b) => TIDY_ADVICE.indexOf(a.advice) - TIDY_ADVICE.indexOf(b.advice) || (a.last ?? '').localeCompare(b.last ?? '') || a.name.localeCompare(b.name));
  if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (d.groupActivity.status === 'partial') gaps.push('Chat and meetings in teams could not be read, so no team is listed. Only groups are.');
  if (unknown) gaps.push(`${n(unknown, 'team or group has', 'teams and groups have')} no activity in the report from Microsoft, and ${unknown === 1 ? 'is' : 'are'} not judged.`);
  if (!users) gaps.push('Users could not be read, so it is not known who to ask.');
  if (!policies || !roles) gaps.push('Sign-in policies or admin roles could not be read. Check that nothing uses a group before you delete it.');
  const asks = [...mine].map(([id, l]): TidyAsk => { const name = byId.get(id)!.displayName, teams = [...l].sort((a, b) => a.name.localeCompare(b.name)); return { id, name, teams: teams.map((r) => r.name), ids: teams.map((r) => r.id), message: tidyLetter(lang, name, teams.map((r) => ({ name: r.name, last: r.last }))) }; }).sort((a, b) => b.teams.length - a.teams.length || a.name.localeCompare(b.name));
  const ready = rows.filter((r) => r.type === 'Team' && (r.advice === 'Archive' || r.advice === 'Probably empty')).map((r) => r.id);
  return { rows, known: groups.length - unknown, unknown, storageBytes: rows.filter((r) => r.advice !== 'Leave alone').reduce((t, r) => t + r.storageBytes, 0), days, asks, script: archiveScript(ready), scripted: ready.length, gaps };
}
const years = (d: number) => (d < 60 ? n(d, 'day') : d < 730 ? n(Math.floor(d / 30.44), 'month') : n(Math.floor(d / 365.25), 'year'));
