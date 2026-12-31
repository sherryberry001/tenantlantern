import { skuName } from './controls';
import { isInactive, n } from './controls/helpers';
import { type Lang, newColleagueLetter } from './letters';
import { isBroad, topicOf } from './open-spaces';
import { addMemberScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, M365Group } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k]?.status) ? (d[k].data as DatasetMap[K] | null) : null);
/** How many colleagues to compare with, and how much of the access they must share. */
const PEERS = 5, ALIKE = 1 / 3, MOST = 0.6;

export type NewAdvice = 'Give' | 'Ask the owner' | 'Do not copy';
export interface NewSpace { id: string; start: string | null; name: string; advice: NewAdvice; why: string; /** Active owners who can answer. */ owners: string[] }
export interface NewAsk { id: string; name: string; email: string; teams: string[]; message: string }
export interface NewColleague {
  /** The account to start from. */ like: string; peers: { start: string; name: string; shared: number }[]; rows: NewSpace[]; licences: string[]; asks: NewAsk[];
  text: string; script: string | null; /** Why there is no script. */ blocked: string | null; gaps: string[];
}

/** What a new person needs to do the same job as somebody here, without copying what that person has collected over the years. null for a guest, an account that is not a person, or when users or groups could not be read. */
export function newColleague(d: Datasets, id: string, now: Date, inactiveDays: number, lang: Lang = 'en'): NewColleague | null {
  const users = read(d, 'users'), groups = read(d, 'groups'), me = users?.find((u) => u.id === id); if (!users || !groups || !me || me.userType === 'Guest' || me.kind) return null;
  const roles = read(d, 'roleAssignments'), policies = read(d, 'caPolicies')?.filter((p) => p.state !== 'disabled'), policyGroups = read(d, 'policyGroups'), skus = read(d, 'skus'), gaps: string[] = [];
  const byId = new Map(users.map((u) => [u.id, u])), here = (x: string) => { const u = byId.get(x); return !!u && !u.kind && u.accountEnabled && u.userType === 'Member' && !isInactive(u, now, inactiveDays); };
  const staff = users.filter((u) => here(u.id)).length, inside = (g: M365Group) => new Set([...(g.memberIds ?? []), ...(g.ownerIds ?? [])]), people = new Map(groups.map((g) => [g.id, inside(g)])), /** An owner who is not a member looks after the team, and may do another job. */ members = new Map(groups.map((g) => [g.id, new Set(g.memberIds ?? [])])), everyone = (g: M365Group) => staff >= 5 && [...people.get(g.id)!].filter(here).length >= staff / 2;
  const mine = groups.filter((g) => people.get(g.id)!.has(id)), telling = groups.filter((g) => !everyone(g)), base = telling.filter((g) => people.get(g.id)!.has(id));

  // Colleagues with nearly the same teams. A team that most people are in says nothing about the job.
  const shared = new Map<string, number>(), total = new Map<string, number>();
  for (const g of telling) for (const x of members.get(g.id)!) if (x !== id && here(x)) { total.set(x, (total.get(x) ?? 0) + 1); if (people.get(g.id)!.has(id)) shared.set(x, (shared.get(x) ?? 0) + 1); }
  const alike = (x: string) => shared.get(x)! / (base.length + total.get(x)! - shared.get(x)!);
  const near = !base.length ? [] : [...shared.keys()].filter((x) => shared.get(x)! >= Math.min(2, base.length) && alike(x) >= ALIKE).sort((a, b) => alike(b) - alike(a) || byId.get(a)!.displayName.localeCompare(byId.get(b)!.displayName) || a.localeCompare(b)).slice(0, PEERS), peers = near.length > 1 ? near : [];

  const excluded = (g: string) => (policies ?? []).filter((p) => p.excludeGroups.includes(g)).map((p) => p.displayName), gives = (g: string) => [...new Set((roles ?? []).filter((r) => r.principalType === 'group' && r.principalId === g).map((r) => r.roleName))];
  const some = (xs: string[]) => `${xs.slice(0, 3).join(', ')}${xs.length > 3 ? ` and ${xs.length - 3} more` : ''}`;
  const judge = (g: M365Group): [NewAdvice, string] => {
    const role = gives(g.id), exception = excluded(g.id), count = peers.filter((x) => members.get(g.id)!.has(x)).length, topic = topicOf(g.displayName), others = [...members.get(g.id)!].filter((x) => x !== id && here(x)).length, many = peers.length ? `${count} of ${peers.length} similar colleagues ${count === 1 ? 'is' : 'are'} in it` : !g.memberIds ? 'The members could not be read' : others ? `${n(others, 'other active colleague is', 'other active colleagues are')} in it` : 'No other active colleague is in it';
    if (role.length) return ['Do not copy', `Gives the admin role ${some(role)}`];
    if (exception.length) return ['Do not copy', `An exception from the sign-in policy ${some(exception)}`];
    if (g.sensitivityLabel && /confidential|secret|restricted|konfidenti|hemlig|vertraulich|fortrolig/i.test(g.sensitivityLabel)) return ['Ask the owner', `Labelled ${g.sensitivityLabel}. ${many}`];
    if (topic && !isBroad(g.displayName)) return ['Ask the owner', `The name points to ${topic}. ${many}`];
    if (everyone(g)) return ['Give', 'At least half of the organisation is in it'];
    return [peers.length && count / peers.length >= MOST ? 'Give' : 'Ask the owner', many];
  };
  const active = (g: M365Group) => [...new Set(g.ownerIds ?? [])].filter((x) => here(x)).sort((a, b) => byId.get(a)!.displayName.localeCompare(byId.get(b)!.displayName) || a.localeCompare(b));
  const rows = mine.map((g): NewSpace => { const [advice, why] = judge(g); return { id: g.id, start: `group:${g.id}`, name: g.displayName, advice, why, owners: active(g).map((x) => byId.get(x)!.displayName) }; });
  // Groups that only exist for policies are not in the list of teams.
  for (const g of policyGroups ?? []) if (!people.has(g.id) && g.memberIds?.includes(id) && excluded(g.id).length) rows.push({ id: g.id, start: null, name: g.displayName, advice: 'Do not copy', why: `An exception from the sign-in policy ${some(excluded(g.id))}`, owners: [] });
  const own = (policies ?? []).filter((p) => p.excludeUsers.includes(id)).map((p) => p.displayName); if (own.length) rows.push({ id: 'policies', start: null, name: 'Exception from sign-in policies', advice: 'Do not copy', why: `The account is an exception from ${some(own)}`, owners: [] });
  for (const r of new Map((roles ?? []).filter((r) => r.principalId === id).map((r) => [r.roleId, r])).values()) rows.push({ id: r.roleId, start: `role:${r.roleId}`, name: r.roleName, advice: 'Do not copy', why: 'Admin role. Decide it on its own, on a separate admin account', owners: [] });
  const order: NewAdvice[] = ['Give', 'Ask the owner', 'Do not copy']; rows.sort((a, b) => order.indexOf(a.advice) - order.indexOf(b.advice) || a.name.localeCompare(b.name));

  const askable = new Map<string, string[]>(), byGroup = new Map(groups.map((g) => [g.id, g])); for (const r of rows) if (r.advice === 'Ask the owner') { const o = active(byGroup.get(r.id)!)[0]; if (o) askable.set(o, [...(askable.get(o) ?? []), r.name]); }
  const asks = [...askable].map(([o, teams]): NewAsk => { const u = byId.get(o)!; return { id: o, name: u.displayName, email: u.userPrincipalName, teams, message: newColleagueLetter(lang, u.displayName, o === id ? null : me.displayName, teams) }; }).sort((a, b) => a.name.localeCompare(b.name));

  if (d.groups.status === 'partial' || groups.some((g) => !g.memberIds)) gaps.push('Not all teams and groups, or their members, could be read, so some can be missing here.');
  if (!skus) gaps.push('Licence names could not be read.');
  const unsafe = [!roles && 'admin roles', (!policies || !policyGroups) && 'sign-in policies'].filter((x): x is string => !!x); if (unsafe.length) gaps.push(`The ${unsafe.join(' and ')} could not be read, so Lantern cannot tell if a group gives more than it seems.`);
  const licences = me.assignedSkuIds.map((s) => { const k = skus?.find((x) => x.skuId === s); return k ? skuName(k.skuPartNumber) : 'Unknown licence'; }), ids = (a: NewAdvice) => rows.filter((r) => r.advice === a).map((r) => r.id);
  return { like: me.displayName, peers: peers.map((x) => ({ start: `user:${x}`, name: byId.get(x)!.displayName, shared: shared.get(x)! })), rows, licences, asks, text: checklist(me.displayName, rows, licences, gaps, now), script: unsafe.length ? null : addMemberScript(ids('Give'), ids('Ask the owner')), blocked: unsafe.length ? `The ${unsafe.join(' and ')} could not be read. Add the person by hand, and look at each group first.` : null, gaps };
}

function checklist(like: string, rows: NewSpace[], licences: string[], gaps: string[], now: Date): string {
  const part = (title: string, items: string[]) => (items.length ? [title, ...items.map((x) => `[ ] ${x}`), ''] : []), of = (a: NewAdvice) => rows.filter((r) => r.advice === a);
  return `${['New colleague: ______________________', `Same job as ${like}. Based on the assessment from ${now.toISOString().slice(0, 10)}`, '', ...(gaps.length ? ['Not complete:', ...gaps.map((g) => `- ${g}`), ''] : []),
    ...part('Before the first day', ['Create the account', ...licences.map((l) => `Licence: ${l}`), 'Prepare how the person signs in and registers MFA the first time']), ...part('Add to these', of('Give').map((r) => r.name)), ...part('Ask the owner first', of('Ask the owner').map((r) => `${r.name}${r.owners.length ? ` (${r.owners.slice(0, 3).join(', ')})` : ' (no active owner)'}`)),
    ...(of('Do not copy').length ? ['Do not copy', ...of('Do not copy').map((r) => `- ${r.name}. ${r.why}`), ''] : [])].join('\n').trimEnd()}\n`;
}
export const newSummary = (c: NewColleague) => { const k = (a: NewAdvice) => c.rows.filter((r) => r.advice === a).length; return `${n(k('Give'), 'team or group', 'teams and groups')} to add, ${k('Ask the owner')} to ask about and ${k('Do not copy')} not to copy.`; };
