import { isInactive, n } from './controls/helpers';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
/** Mail services for private people. An address there does not say which company someone works for. */
const PRIVATE = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|web|proton|protonmail|pm|mail|zoho|fastmail|yandex|telia|bredband|comhem|spray|tele2)\.(com|net|org|me|de|se|no|dk|fi|fr|it|es|nl|be|at|ch|ie|ru|co\.uk|co\.jp|com\.br|com\.au)$/;

export type OutsideState = 'In use' | 'Nobody signs in' | 'Waiting' | 'Not known';
export interface OutsideCompany {
  /** The domain, or a name for accounts without one. */ id: string; name: string; kind: 'Company' | 'Private mail' | 'Other'; state: OutsideState;
  people: number; active: number; /** Latest sign-in by anyone there. */ last: string | null; spaces: string[]; /** What stands out, in words. */ look: string[];
  /** The active owner of most of their teams. */ ask: string | null; /** To find them in the list of guests. */ query: string;
}
export interface OutsideAsk { id: string; name: string; companies: string[]; message: string }
export interface Outside { rows: OutsideCompany[]; people: number; asks: OutsideAsk[]; /** Company domains where somebody still signs in, one per line. */ domains: string[]; gaps: string[] }

/** Where an outside account comes from: "anna_contoso.com#EXT#@tenant" is anna@contoso.com. null when the name does not say. */
export function homeDomain(upn: string): string | null {
  const m = /_([^_@#]+\.[^_@#.]+)#EXT#@/i.exec(upn); return m ? m[1]!.toLowerCase() : null;
}
const isOutside = (u: DirectoryUser) => u.userType === 'Guest' || /#EXT#@/i.test(u.userPrincipalName);
const list = (xs: string[], max: number) => `${xs.slice(0, max).join(', ')}${xs.length > max ? ` and ${xs.length - max} more` : ''}`;

/** The companies that people from outside come from, what they reach, and who to ask about them. null when users could not be read. */
export function outsideCompanies(d: Datasets, now: Date, inactiveDays: number): Outside | null {
  const all = read(d, 'users'); if (!all) return null;
  const users = new Map(all.map((u) => [u.id, u])), groups = read(d, 'groups'), roles = new Set((read(d, 'roleAssignments') ?? []).map((r) => r.principalId)), gaps: string[] = [];
  const by = new Map<string, DirectoryUser[]>(); for (const u of all) if (isOutside(u)) { const k = homeDomain(u.userPrincipalName) ?? ''; by.set(k, [...(by.get(k) ?? []), u]); }
  const home = new Map([...by].flatMap(([k, us]) => us.map((u) => [u.id, k] as const))), pending = (u: DirectoryUser) => u.externalUserState === 'PendingAcceptance';
  const spaces = new Map<string, { name: string; owners: string[]; people: Set<string> }[]>();
  for (const g of groups ?? []) {
    const here = new Map<string, Set<string>>();
    for (const id of [...g.guestIds, ...(g.memberIds ?? []), ...(g.ownerIds ?? [])]) { const k = home.get(id); if (k !== undefined) { let s = here.get(k); if (!s) here.set(k, (s = new Set())); s.add(id); } }
    // Only someone inside who is still around can answer.
    const owners = here.size ? (g.ownerIds ?? []).filter((o) => { const u = users.get(o); return u && !u.kind && u.accountEnabled && !isOutside(u) && !isInactive(u, now, inactiveDays); }) : [];
    for (const [k, people] of here) spaces.set(k, [...(spaces.get(k) ?? []), { name: g.displayName, owners, people }]);
  }
  const admin = new Set<string>(), letters = new Map<string, Part[]>();
  const rows = [...by].map(([k, us]): OutsideCompany => {
    const on = us.filter((u) => u.accountEnabled), waiting = on.filter(pending), joined = on.filter((u) => !pending(u)), unknown = joined.filter((u) => u.lastSignIn === undefined).length, idle = joined.filter((u) => isInactive(u, now, inactiveDays)).length, active = joined.length - idle - unknown;
    const state: OutsideState = active ? 'In use' : unknown ? 'Not known' : !joined.length && waiting.length ? 'Waiting' : 'Nobody signs in';
    const admins = on.filter((u) => roles.has(u.id)).length, inside = on.filter((u) => u.userType === 'Member').length, old = waiting.filter((u) => now.getTime() - new Date(u.createdDateTime).getTime() > 30 * 86_400_000).length, off = us.length - on.length, mine = spaces.get(k) ?? [], look: string[] = [];
    const open = waiting.filter((u) => roles.has(u.id)).length;
    if (open) look.push(`${n(open, 'invitation')} not accepted, but with an admin role. Whoever opens it gets the role`);
    if (admins > open) look.push(`${n(admins - open, 'person has', 'people have')} an admin role`);
    if (inside) look.push(`${n(inside, 'person counts', 'people count')} as a member, not as a guest`);
    if (active && idle) look.push(`${idle} of ${joined.length} ${idle === 1 ? 'does' : 'do'} not sign in any more`);
    if (old) look.push(`${n(old, 'invitation')} older than 30 days`);
    if (off) look.push(`${n(off, 'account is', 'accounts are')} turned off`);
    if (!k) look.push('The account name does not say where they come from');
    if (admins) admin.add(k || 'other');
    const score = new Map<string, number>(); for (const s of mine) for (const o of s.owners) score.set(o, (score.get(o) ?? 0) + s.people.size);
    const name = (id: string) => users.get(id)!.displayName, best = [...score].sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0])))[0]?.[0];
    const row: OutsideCompany = { id: k || 'other', name: k || 'Not known', kind: !k ? 'Other' : PRIVATE.test(k) ? 'Private mail' : 'Company', state, people: us.length, active, last: joined.reduce<string | null>((a, u) => (u.lastSignIn && (!a || u.lastSignIn > a) ? u.lastSignIn : a), null), spaces: mine.map((s) => s.name).sort((a, b) => a.localeCompare(b)), look, ask: best ? name(best) : null, query: k ? `_${k}#` : '' };
    if (best) {
      // Only teams the person owns, and the people in them. Even the name of another team can be a secret.
      const own = mine.filter((s) => s.owners.includes(best)), sorted = (xs: string[]) => xs.sort((a, b) => a.localeCompare(b));
      letters.set(best, [...(letters.get(best) ?? []), { row, teams: sorted(own.map((s) => s.name)), people: sorted([...new Set(own.flatMap((s) => [...s.people]))].map(name)) }]);
    }
    return row;
  });
  const order = (r: OutsideCompany) => ['Nobody signs in', 'Waiting', 'Not known', 'In use'].indexOf(r.state); rows.sort((a, b) => Number(admin.has(b.id)) - Number(admin.has(a.id)) || order(a) - order(b) || b.people - a.people || a.name.localeCompare(b.name));
  if (d.users.status === 'partial') gaps.push('Not everything about users could be read, so some can be missing here.');
  if (rows.some((r) => r.state === 'Not known')) gaps.push('Sign-in activity could not be read for some accounts, so it is not known if they are used.');
  if (!groups) gaps.push('Teams and groups could not be read, so it is not known what these people reach or who to ask.'); else if (d.groups.status === 'partial' || groups.some((g) => !g.memberIds || !g.ownerIds)) gaps.push('Not all teams, members or owners could be read, so some can be missing here.');
  if (d.roleAssignments.status !== 'ok') gaps.push('Not all admin roles could be read, so an outside account with a role can be missed.');
  return {
    rows, people: rows.reduce((t, r) => t + r.people, 0), gaps, domains: rows.filter((r) => r.kind === 'Company' && r.state === 'In use').map((r) => r.name).sort(),
    asks: [...letters].map(([id, own]) => { const name = users.get(id)!.displayName, parts = [...own].sort((a, b) => order(a.row) - order(b.row) || b.people.length - a.people.length || a.row.name.localeCompare(b.row.name)); return { id, name, companies: parts.map((p) => p.row.name), message: letter(name, parts, inactiveDays) }; }).sort((a, b) => b.companies.length - a.companies.length || a.name.localeCompare(b.name)),
  };
}
interface Part { row: OutsideCompany; teams: string[]; people: string[] }
const letter = (name: string, parts: Part[], days: number) => [`Hi ${name},`, '', `People from outside our company can open teams in Microsoft 365. You own the teams below, so you may know if these people still need them.`, '',
  ...parts.flatMap(({ row: r, teams, people }) => [`${r.kind === 'Private mail' ? `Private addresses at ${r.name}` : r.kind === 'Other' ? 'Unknown company' : r.name}`, `- People: ${list(people, 10)}`, `- Teams: ${list(teams, 10)}`, ...(r.state === 'Nobody signs in' ? [`- Nobody there has signed in for ${days} days`] : r.state === 'Waiting' ? ['- Nobody there has accepted the invitation'] : []), '']),
  'Please answer for each one: keep, remove, or keep only some of the people. Nothing changes until you have answered.', ''].join('\n');
