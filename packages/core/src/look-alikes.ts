import { daysSince, isInactive, n } from './controls/helpers';
import { type Lang, lookAlikeLetter } from './letters';
import { orgWords } from './shared-admins';
import type { DatasetKey, DatasetMap, Datasets, M365Group } from './types';
import { groupUses, madeByMicrosoft } from './unused-teams';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k]?.status) ? (d[k].data as DatasetMap[K] | null) : null);
const plain = (s: string) => s.toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
/** Words that say that it is a team, or which version it is, but not what it is about. Numbers stay, since a budget for another year is another thing. */
const FILLER = new Set('team teams teamet group groups grupp gruppen grupper project projekt projektet department dept avdelning avdelningen the and och for of old gammal gamla new ny nya nytt copy kopia archive archived arkiv intern internal sharepoint site'.split(' '));
const TAIL = /(?:teamet|team|gruppen|grupp|group|avdelningen|projektet|projekt)$/;
/** Members in common, from the smaller side, for a name that only resembles the other. And of everyone in both, for people alone. */
const RESEMBLES = 0.5, SAME_PEOPLE = 0.8, SMALLEST = 4, WHOLE_STAFF = 0.8;

export type AlikeAdvice = 'Easy to mix up' | 'Close the old one' | 'Choose one' | 'Give a clearer name' | 'Ask if both are needed';
export const ALIKE_ADVICE: Record<AlikeAdvice, { tone: 'high' | 'medium' | 'low'; next: string }> = {
  'Easy to mix up': { tone: 'high', next: 'Rename one today, so that nobody saves in the wrong place. Then decide if both are needed.' },
  'Close the old one': { tone: 'medium', next: 'Move what is worth keeping, then archive or delete the one that nobody uses.' },
  'Choose one': { tone: 'medium', next: 'Decide which one to keep, move the files and tell the members. Chats cannot be moved.' },
  'Give a clearer name': { tone: 'low', next: 'They seem to be for different people. Add the department or the place to the names.' },
  'Ask if both are needed': { tone: 'low', next: 'A project and a department can have the same people for a good reason. Ask before you do anything.' },
};
const ORDER = Object.keys(ALIKE_ADVICE) as AlikeAdvice[];
export interface AlikeTeam { id: string; name: string; type: 'Team' | 'Group'; open: boolean; members: number; guests: number; /** undefined when the activity is not known. */ last: string | null | undefined; files: number | null; owners: string[]; /** Lantern would keep this one. */ keep: boolean; /** What needs it, such as a sign-in policy. */ uses: string[] }
export interface AlikeSet { id: string; alike: 'Same name' | 'Similar name' | 'Same people'; advice: AlikeAdvice; why: string; teams: AlikeTeam[] }
export interface AlikeAsk { id: string; name: string; sets: number; teams: string[]; message: string }
export interface LookAlikes { sets: AlikeSet[]; /** Teams and groups in the sets. */ teams: number; asks: AlikeAsk[]; gaps: string[] }

/** What the name is about, without filler. Only the whole name counts when nothing else is left. */
function topic(name: string, org: Set<string>): string[] {
  const all = plain(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean), words = all.filter((w) => !FILLER.has(w) && !org.has(w)).map((w) => { const cut = w.replace(TAIL, ''); return cut.length > 2 ? cut : w; });
  return [...new Set(words.length ? words : ['=', ...all])].sort();
}
const inBoth = (a: Set<string>, b: Set<string>) => { const [x, y] = a.size < b.size ? [a, b] : [b, a]; let c = 0; for (const id of x) if (y.has(id)) c++; return c; };

/** Teams and groups that look like the same thing twice, by name or by people. null when the groups could not be read. */
export function lookAlikes(d: Datasets, now: Date, settings: { inactiveSiteDays: number; inactiveUserDays: number }, lang: Lang = 'en'): LookAlikes | null {
  const groups = read(d, 'groups')?.filter((g) => !madeByMicrosoft(g.displayName)).sort((a, b) => a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id)); if (!groups) return null;
  const users = read(d, 'users'), byId = new Map((users ?? []).map((u) => [u.id, u])), activity = read(d, 'groupActivity'), seen = new Map((activity ?? []).map((a) => [a.id, a])), org = new Set(orgWords(read(d, 'organisation')).map(plain)), usesOf = groupUses(d), gaps: string[] = [];
  const people = new Map(groups.filter((g) => g.memberIds).map((g) => [g.id, new Set(g.memberIds)])), topics = new Map(groups.map((g) => [g.id, topic(g.displayName, org)])), taken = new Set<string>(), found: { alike: AlikeSet['alike']; list: M365Group[] }[] = [];
  const by = new Map<string, M365Group[]>(), word = new Map<string, M365Group[]>(), push = (m: Map<string, M365Group[]>, k: string, g: M365Group) => { const l = m.get(k); if (l) l.push(g); else m.set(k, [g]); };
  for (const g of groups) { push(by, topics.get(g.id)!.join(' '), g); for (const w of topics.get(g.id)!) push(word, w, g); }

  // A shorter name inside a longer one is not enough alone, so half of the smaller one has to be the same people.
  const near = (a: M365Group, b: M365Group) => { const x = people.get(a.id), y = people.get(b.id); return !!x && !!y && Math.min(x.size, y.size) > 1 && inBoth(x, y) >= RESEMBLES * Math.min(x.size, y.size); };
  for (const [key, list] of [...by].sort(([a], [b]) => a.split(' ').length - b.split(' ').length || a.localeCompare(b))) {
    const own = list.filter((g) => !taken.has(g.id)), t = topics.get(list[0]!.id)!; if (!own.length) continue;
    const longer = t[0] === '=' ? [] : (word.get(t[0]!) ?? []).filter((g) => !taken.has(g.id) && topics.get(g.id)!.join(' ') !== key && t.every((w) => topics.get(g.id)!.includes(w)) && own.some((o) => near(o, g)));
    const all = [...own, ...longer]; if (all.length < 2) continue;
    for (const g of all) taken.add(g.id); found.push({ alike: new Set(all.map((g) => plain(g.displayName).trim())).size === 1 ? 'Same name' : 'Similar name', list: all });
  }
  // Only sets that share one of their rarest members can be alike enough, which keeps this fast with thousands of teams.
  const staff = (users ?? []).filter((u) => u.accountEnabled && u.userType === 'Member' && !isInactive(u, now, settings.inactiveUserDays)).length, often = new Map<string, number>(); for (const m of people.values()) for (const id of m) often.set(id, (often.get(id) ?? 0) + 1);
  const rare = new Map<string, M365Group[]>(), done = new Set(taken), fit = groups.filter((g) => { const m = people.get(g.id); return !taken.has(g.id) && m && m.size >= SMALLEST && !(staff && m.size >= WHOLE_STAFF * staff); });
  const front = (m: Set<string>) => [...m].sort((a, b) => often.get(a)! - often.get(b)! || a.localeCompare(b)).slice(0, m.size - Math.ceil(SAME_PEOPLE * m.size) + 1);
  for (const g of fit) for (const id of front(people.get(g.id)!)) push(rare, id, g);
  for (const g of fit) {
    if (done.has(g.id)) continue; const m = people.get(g.id)!;
    const others = [...new Set(front(m).flatMap((id) => rare.get(id)!))].filter((o) => { if (o.id === g.id || done.has(o.id)) return false; const x = people.get(o.id)!, c = inBoth(m, x); return c >= SAME_PEOPLE * (m.size + x.size - c); });
    if (others.length) { const all = [g, ...others]; for (const x of all) done.add(x.id); found.push({ alike: 'Same people', list: all }); }
  }

  const here = (id: string) => { const u = byId.get(id); return !!u && !u.kind && u.accountEnabled && u.userType === 'Member' && !isInactive(u, now, settings.inactiveUserDays); }, mine = new Map<string, AlikeSet[]>();
  const sets = found.map(({ alike, list }): AlikeSet => {
    const state = (g: M365Group) => { const a = seen.get(g.id); if (!a || (g.isTeam && a.team === undefined)) return undefined; return [a.group, a.team].filter((x): x is string => !!x).sort().at(-1) ?? null; };
    const quiet = (t: AlikeTeam) => { const days = daysSince(t.last, now); return days === null || days >= settings.inactiveSiteDays; };
    const teams = list.map((g): AlikeTeam => ({ id: g.id, name: g.displayName, type: g.isTeam ? 'Team' : 'Group', open: g.visibility === 'Public', members: g.memberCount, guests: g.guestIds.length, last: state(g), files: seen.get(g.id)?.files ?? null, owners: [...new Set(g.ownerIds ?? [])].filter(here).map((o) => byId.get(o)!.displayName).sort((a, b) => a.localeCompare(b)), keep: false, uses: usesOf(g.id) }));
    const known = teams.every((t) => t.last !== undefined), used = known ? teams.filter((t) => !quiet(t)) : [], idle = known ? teams.filter((t) => quiet(t) && !t.uses.length) : [];
    teams.sort((a, b) => Number(!!b.uses.length) - Number(!!a.uses.length) || (known ? Number(quiet(a)) - Number(quiet(b)) : 0) || (b.files ?? 0) - (a.files ?? 0) || b.members - a.members || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const first = list[0]!, sizes = list.map((g) => people.get(g.id)), common = sizes.every((x) => x) ? [...sizes[0]!].filter((id) => sizes.every((x) => x!.has(id))).length : null;
    const open = new Set(teams.map((t) => t.open)).size > 1, outside = new Set(teams.map((t) => t.guests > 0)).size > 1, named = alike !== 'Same people';
    const advice: AlikeAdvice = !named ? (used.length && idle.length ? 'Close the old one' : 'Ask if both are needed') : (open || outside) && used.length > 1 ? 'Easy to mix up' : used.length && idle.length >= teams.length - 1 ? 'Close the old one' : common === 0 ? 'Give a clearer name' : 'Choose one';
    if (used.length && (advice === 'Choose one' || advice === 'Close the old one')) teams[0]!.keep = true;
    const reasons = [
      ...(advice === 'Easy to mix up' ? [open ? 'Everyone here can open one of them, but not the other' : 'Only one of them has guests, so a file in the wrong place reaches people outside'] : []),
      !known ? 'It is not known which one is used' : used.length === teams.length ? `${teams.length === 2 ? 'Both' : `All ${teams.length}`} are in use, so people save in ${teams.length} places` : used.length ? `${used.length} of ${teams.length} ${used.length === 1 ? 'is' : 'are'} in use` : `None of them has been used for ${settings.inactiveSiteDays} days, so perhaps all of them can go`,
      common === null ? 'The members could not be compared' : common ? `${n(common, 'person is', 'people are')} in ${teams.length === 2 ? 'both' : 'all'}` : `Nobody is in ${teams.length === 2 ? 'both' : 'all of them'}`,
    ];
    const set: AlikeSet = { id: first.id, alike, advice, why: reasons.join('. '), teams };
    // One owner gets the question. Someone who owns more of them knows more.
    const count = new Map<string, number>(); for (const g of list) for (const o of new Set(g.ownerIds ?? [])) if (here(o)) count.set(o, (count.get(o) ?? 0) + 1);
    const who = [...count].sort((a, b) => b[1] - a[1] || byId.get(a[0])!.displayName.localeCompare(byId.get(b[0])!.displayName) || a[0].localeCompare(b[0]))[0]?.[0]; if (who) mine.set(who, [...(mine.get(who) ?? []), set]);
    return set;
  }).sort((a, b) => ORDER.indexOf(a.advice) - ORDER.indexOf(b.advice) || b.teams.length - a.teams.length || a.teams[0]!.name.localeCompare(b.teams[0]!.name));
  if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (people.size < groups.length) gaps.push(`The members of ${n(groups.length - people.size, 'team or group', 'teams and groups')} could not be read, so ${groups.length - people.size === 1 ? 'it is' : 'they are'} only compared by the full name.`);
  if (!activity) gaps.push('Activity could not be read, so it is not known which one is used.'); else if (d.groupActivity.status === 'partial') gaps.push('Chat and meetings in teams could not be read, so it is not known which team is used.');
  if (!users) gaps.push('Users could not be read, so it is not known who to ask.');
  const asks = [...mine].map(([id, l]): AlikeAsk => ({ id, name: byId.get(id)!.displayName, sets: l.length, teams: l.map((s) => { const c = new Map<string, number>(); for (const t of s.teams) c.set(t.name, (c.get(t.name) ?? 0) + 1); return [...c].map(([name, k]) => (k > 1 ? `${k} named ${name}` : name)).join(' and '); }), message: lookAlikeLetter(lang, byId.get(id)!.displayName, l.map((s) => s.teams.map((t) => ({ name: t.name, type: t.type, last: t.last, files: t.files })))) })).sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name));
  return { sets, teams: sets.reduce((t, s) => t + s.teams.length, 0), asks, gaps };
}
