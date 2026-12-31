import { daysSince, GLOBAL_ADMIN, isInactive, isPrivileged, n } from './controls/helpers';
import { handoverLetter, type Lang } from './letters';
import { ownership } from './ownership';
import { madeByMicrosoft } from './unused-teams';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
/** A secret that runs out this soon can stop an app while the owner is away. */
const SOON = 90, MANY = 8, TOP = 3;

export type KeyLevel = 'High' | 'Medium' | 'Low';
export interface KeyTeam { id: string; name: string; type: 'Team' | 'Group'; members: number; /** Who could own it too. */ standIn: string | null }
export interface KeyApp { id: string | null; name: string; /** The day the last secret or certificate runs out. */ ends: string; soon: boolean; /** null when sign-ins could not be read. */ used: boolean | null }
export interface KeyRole { id: string; name: string; chief: boolean; /** Another active Global Administrator can do the same. */ covered: boolean }
export interface KeyPerson {
  id: string; start: string; name: string; email: string; level: KeyLevel; /** The worst that happens, in a sentence. */ worst: string;
  teams: KeyTeam[]; apps: KeyApp[]; roles: KeyRole[]; /** Knows most of the same teams. */ standIn: { id: string; name: string; teams: number } | null; message: string;
}
export interface KeyPeople { rows: KeyPerson[]; /** Teams with one active owner that depend on the first few people, of all that are known. */ top: { people: number; teams: number; of: number } | null; gaps: string[] }

/** What nobody else can look after when a person is away: teams, apps and admin roles together. null when users could not be read, or neither teams, apps nor roles. */
export function keyPeople(d: Datasets, now: Date, inactiveDays: number, lang: Lang = 'en'): KeyPeople | null {
  const all = read(d, 'users'), groups = read(d, 'groups'), apps = read(d, 'applications'), roles = read(d, 'roleAssignments'); if (!all || (!groups && !apps && !roles)) return null;
  const users = new Map(all.map((u) => [u.id, u])), whole = d.users.status === 'ok', gaps: string[] = [], here = (u: DirectoryUser | undefined): u is DirectoryUser => !!u && !u.kind && u.accountEnabled && u.externalUserState !== 'PendingAcceptance' && !isInactive(u, now, inactiveDays);
  const mine = new Map<string, Pick<KeyPerson, 'teams' | 'apps' | 'roles'>>(), of = (id: string) => { const x = mine.get(id) ?? { teams: [], apps: [], roles: [] }; mine.set(id, x); return x; };

  const own = ownership(d, now, inactiveDays), rows = new Map(own?.rows.map((r) => [r.id, r]));
  for (const a of own?.alone ?? []) if (here(users.get(a.id))) of(a.id).teams = a.ids.filter((id) => !madeByMicrosoft(rows.get(id)!.name)).map((id) => { const r = rows.get(id)!; return { id, name: r.name, type: r.type, members: r.members, standIn: r.suggested[0]?.name ?? null }; });

  const sps = new Map((read(d, 'servicePrincipals') ?? []).map((s) => [s.appId, s])), spIds = new Set([...sps.values()].map((s) => s.id)), signIns = read(d, 'appSignIns'), used = new Map((signIns ?? []).map((s) => [s.appId, [s.asApp, s.forUser].filter((x): x is string => !!x).sort().at(-1) ?? null])); let dark = 0;
  for (const a of apps ?? []) {
    const sp = sps.get(a.appId), live = a.credentials.filter((c) => new Date(c.endDateTime) > now).map((c) => c.endDateTime).sort(); if (!live.length || sp?.accountEnabled === false) continue;
    if (!a.ownerIds || (!whole && a.ownerIds.some((o) => !users.has(o) && !spIds.has(o)))) { dark++; continue; }
    const left = [...new Set(a.ownerIds)].filter((o) => here(users.get(o))); if (left.length !== 1) continue;
    const ends = live.at(-1)!, last = daysSince(used.get(a.appId) ?? null, now), busy = last !== null && last < inactiveDays ? true : d.appSignIns?.status === 'ok' ? false : null;
    of(left[0]!).apps.push({ id: sp?.id ?? null, name: a.displayName, ends, soon: (Date.parse(ends) - now.getTime()) / 864e5 <= SOON && busy !== false, used: busy });
  }

  const wide = (roles ?? []).filter((r) => r.scope === '/' && isPrivileged(r.roleId)), known = d.roleAssignments.status === 'ok', groupHeld = new Set(wide.filter((r) => r.principalType === 'group').map((r) => r.roleId)); let spare = false;
  const chiefs = new Set(wide.filter((r) => r.roleId === GLOBAL_ADMIN && r.principalType === 'user' && here(users.get(r.principalId))).map((r) => r.principalId));
  // With a group or an unread assignment behind a role, nobody can say that one person is alone with it.
  if (known && whole) for (const role of new Set(wide.map((r) => r.roleId))) {
    const held = wide.filter((r) => r.roleId === role && r.principalType === 'user'), left = [...new Set(held.map((r) => r.principalId))].filter((id) => here(users.get(id))); if (left.length !== 1 || groupHeld.has(role)) continue;
    const chief = role === GLOBAL_ADMIN; if (chief) spare = held.some((r) => { const u = users.get(r.principalId); return u?.kind === 'emergency' && u.accountEnabled; });
    of(left[0]!).roles.push({ id: role, name: held[0]!.roleName, chief, covered: !chief && [...chiefs].some((c) => c !== left[0]) });
  }

  const people = [...mine].filter(([, x]) => x.teams.length + x.apps.length + x.roles.length).map(([id, x]): KeyPerson => {
    const u = users.get(id)!, chief = x.roles.some((r) => r.chief), soon = x.apps.filter((a) => a.soon).sort((a, b) => a.ends.localeCompare(b.ends)), total = x.teams.length + x.apps.length + x.roles.length;
    x.teams.sort((a, b) => b.members - a.members || a.name.localeCompare(b.name)); x.apps.sort((a, b) => Number(b.soon) - Number(a.soon) || Number(a.used === false) - Number(b.used === false) || a.ends.localeCompare(b.ends) || a.name.localeCompare(b.name)); x.roles.sort((a, b) => Number(b.chief) - Number(a.chief) || a.name.localeCompare(b.name));
    const count = new Map<string, number>(), ids = new Set(x.teams.map((t) => t.id)); for (const g of groups ?? []) if (ids.has(g.id)) for (const m of new Set(g.memberIds ?? [])) { const c = users.get(m); if (m !== id && here(c) && c.userType === 'Member') count.set(m, (count.get(m) ?? 0) + 1); }
    const best = [...count].sort((a, b) => b[1] - a[1] || users.get(a[0])!.displayName.localeCompare(users.get(b[0])!.displayName) || a[0].localeCompare(b[0]))[0], busy = x.apps.filter((a) => a.used !== false).length;
    const worst = chief ? (spare ? 'Only an emergency account is left to change the most important settings' : 'Nobody else can change the most important settings, or let a locked out administrator in') : soon.length ? `${soon[0]!.name} stops on ${soon[0]!.ends.slice(0, 10)} if nobody renews it` : total >= MANY ? `Alone with ${[x.teams.length ? n(x.teams.length, 'team or group', 'teams and groups') : '', x.apps.length ? n(x.apps.length, 'app') : '', x.roles.length ? n(x.roles.length, 'admin role') : ''].filter(Boolean).join(', ')}` : busy ? `Nobody else looks after ${busy === 1 ? x.apps.find((a) => a.used !== false)!.name : n(busy, 'app')}` : x.teams.length ? `Nobody can let people in or remove them in ${x.teams.length === 1 ? x.teams[0]!.name : n(x.teams.length, 'team or group', 'teams and groups')}` : x.roles.length ? `Nobody else has the role ${x.roles[0]!.name}${x.roles.every((r) => r.covered) ? ', but a Global Administrator can step in' : ''}` : 'Little, since the apps are not used';
    return { id, start: `${u.userType === 'Guest' ? 'guest' : 'user'}:${id}`, name: u.displayName, email: u.userPrincipalName, level: chief || soon.length || total >= MANY ? 'High' : busy || total >= 3 ? 'Medium' : 'Low', worst, ...x, standIn: best ? { id: best[0], name: users.get(best[0])!.displayName, teams: best[1] } : null,
      message: handoverLetter(lang, u.displayName, { teams: x.teams.map((t) => t.name), apps: x.apps.map((a) => ({ name: a.name, ends: a.ends })), roles: x.roles.map((r) => r.name) }) };
  });
  const rank: KeyLevel[] = ['High', 'Medium', 'Low'], size = (p: KeyPerson) => p.teams.length + p.apps.length * 2 + p.roles.length + (p.roles.some((r) => r.chief) ? 1000 : 0) + (p.apps.some((a) => a.soon) ? 100 : 0);
  people.sort((a, b) => rank.indexOf(a.level) - rank.indexOf(b.level) || size(b) - size(a) || a.name.localeCompare(b.name));
  const heavy = people.map((p) => p.teams.length).filter(Boolean).sort((a, b) => b - a).slice(0, TOP);
  gaps.push(...(own?.gaps ?? ['Teams and groups could not be read.'])); if (!apps) gaps.push('App registrations could not be read.'); if (dark) gaps.push(`The owners of ${n(dark, 'app')} could not be read, so ${dark === 1 ? 'it is' : 'they are'} missing here.`);
  if (!known || !whole) gaps.push('Not all admin roles or accounts could be read, so nobody is shown as the only one with a role.'); else if (groupHeld.size) gaps.push(`${n(groupHeld.size, 'admin role is', 'admin roles are')} given through a group, and ${groupHeld.size === 1 ? 'is' : 'are'} not judged here.`);
  return { rows: people, top: own && heavy.length ? { people: heavy.length, teams: heavy.reduce((a, b) => a + b, 0), of: own.total } : null, gaps };
}
