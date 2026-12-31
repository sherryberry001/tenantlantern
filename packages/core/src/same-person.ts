import { isInactive, n } from './controls/helpers';
import { homeDomain, isPrivateMail } from './outside';
import { namesNobody, orgWords } from './shared-admins';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser, Organisation } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k]?.status) ? (d[k].data as DatasetMap[K] | null) : null);
/** Words that say what an account is for. The rest of the name says who it is. */
const ADMIN = new Set(['adm', 'admin', 'administrator', 'ga', 'priv', 'privileged', 't0', 't1', 't2', 'tier0', 'tier1', 'tier2']);
const OTHER = new Set(['cloud', 'test', 'ext', 'extern', 'external', 'guest', 'gast', 'konsult', 'consultant', 'konto', 'account', 'user', 'onmicrosoft']);
const plain = (s: string) => s.toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '');
const split = (s: string) => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const rest = (words: string[]) => words.filter((w) => !ADMIN.has(w) && !OTHER.has(w));
const who = (words: string[]) => rest(words).map((w) => w.replace(/\d+$/, '')).filter(Boolean);
const local = (upn: string) => (/^(.*)_[^_@#]+#EXT#@/i.exec(upn)?.[1] ?? upn.split('@')[0]!);

/** First and last name, whatever the order. null when it does not look like a person: one word, many words, or a number, as in a meeting room or a name made by a system. */
function nameWords(u: DirectoryUser, org: string[]): string[] | null {
  const short = u.displayName.replace(/[([{].*?[)\]}]/g, ' '), cut = who(split(short.split(/\s[-–|/]\s/)[0]!)), all = cut.length > 1 ? cut : who(split(short)), numbered = rest(split(short)).some((w) => /\d/.test(w)), own = all.filter((w) => !org.includes(w)), words = own.length > 1 ? own : all;
  return !numbered && words.length > 1 && words.length < 5 && words.join('').length > 5 ? words : null;
}
const key = (words: string[]) => [...words].sort().join(' ');

export type SameAdvice = 'Still open' | 'Role on a guest account' | 'Role on both' | 'Private address' | 'Probably replaced' | 'Check who it is' | 'Two ways in' | 'As it should be';
export const SAME_ADVICE: Record<SameAdvice, { tone: 'high' | 'medium' | 'low' | 'good'; next: string }> = {
  'Still open': { tone: 'high', next: 'Ask if the person left. If so, close the other account too. Someone who came back as a guest can be right.' },
  'Role on a guest account': { tone: 'high', next: 'Move the role to an account in your own organisation. The home organisation decides over the password and MFA of a guest.' },
  'Role on both': { tone: 'high', next: 'Keep the role on the admin account only, so that a stolen everyday password is not enough.' },
  'Private address': { tone: 'medium', next: 'Ask the person to use the work account, and remove the guest. It stays open when the person leaves.' },
  'Probably replaced': { tone: 'medium', next: 'Ask the person if the unused account can go.' },
  'Check who it is': { tone: 'medium', next: 'It can be two people with the same name. If it is one person, choose which account to keep.' },
  'Two ways in': { tone: 'low', next: 'Fine if both are needed. Remember both when the person leaves.' },
  'As it should be': { tone: 'good', next: 'Nothing to do. Remember both when the person leaves.' },
};
export type SameState = 'Turned off' | 'Invited' | 'Not used' | 'In use' | 'Not known';
export interface SameAccount { id: string; start: string; name: string; email: string; type: 'Ordinary' | 'Admin' | 'Guest'; state: SameState; roles: string[]; /** null when groups could not be read. */ teams: number | null }
export interface SamePerson { id: string; name: string; advice: SameAdvice; why: string; accounts: SameAccount[]; /** The one to look at. */ look: SameAccount; /** Only the address ties them together. */ byAddress: boolean }
export interface SamePeople { rows: SamePerson[]; gaps: string[] }

/** Accounts that seem to belong to one person, from names and addresses. Marked accounts are left out, since someone has said what they are. */
function together(users: DirectoryUser[], org: Organisation | null): { accounts: DirectoryUser[]; byAddress: boolean }[] {
  const own = orgWords(org).map(plain), named = users.filter((u) => !u.kind).map((u) => ({ u, words: namesNobody({ displayName: u.displayName, userPrincipalName: u.displayName }, org) ? null : nameWords(u, own) })), by = new Map<string, DirectoryUser[]>(), joined = new Map<string, string>(), count = new Map<string, number>(), address = new Set<string>();
  for (const { words } of named) if (words) { const k = key(words); by.set(k, []); count.set(k, (count.get(k) ?? 0) + 1); joined.set(words.join(''), k); }
  for (const { u, words } of named) {
    const parts = who(split(local(u.userPrincipalName))), run = parts.join(''), byLocal = (parts.length > 1 && by.has(key(parts)) ? key(parts) : null) ?? joined.get(run) ?? joined.get(run.replace(/^(admin|adm|ga|t0)/, ''));
    // The name comes first. An address only counts for another name when they have a word in common, since accounts are sometimes reused.
    const mine = words && key(words), k = !mine ? byLocal : byLocal && byLocal !== mine && count.get(mine) === 1 && byLocal.split(' ').some((w) => words.includes(w)) ? byLocal : mine;
    if (k) { by.get(k)!.push(u); if (k !== mine) address.add(k); }
  }
  return [...by].filter(([, l]) => l.length > 1).map(([k, accounts]) => ({ accounts, byAddress: address.has(k) }));
}

/** People who seem to have several accounts, and what to do about it. null when users could not be read. */
export function samePeople(d: Datasets, now: Date, inactiveDays: number): SamePeople | null {
  const users = read(d, 'users'); if (!users) return null;
  const roles = read(d, 'roleAssignments'), groups = read(d, 'groups'), held = new Map<string, Set<string>>(), teams = new Map<string, number>(), gaps: string[] = [];
  for (const r of roles ?? []) held.set(r.principalId, (held.get(r.principalId) ?? new Set()).add(r.roleName));
  for (const g of groups ?? []) for (const x of new Set([...g.guestIds, ...(g.memberIds ?? []), ...(g.ownerIds ?? [])])) teams.set(x, (teams.get(x) ?? 0) + 1);
  const guest = (u: DirectoryUser) => u.userType === 'Guest' || /#EXT#@/i.test(u.userPrincipalName);
  const state = (u: DirectoryUser): SameState => (!u.accountEnabled ? 'Turned off' : u.externalUserState === 'PendingAcceptance' ? 'Invited' : u.lastSignIn === undefined ? 'Not known' : isInactive(u, now, inactiveDays) ? 'Not used' : 'In use');
  const account = (u: DirectoryUser): SameAccount => ({ id: u.id, start: `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`, name: u.displayName, email: u.userPrincipalName, type: guest(u) ? 'Guest' : [...split(u.displayName), ...split(local(u.userPrincipalName))].some((w) => ADMIN.has(w)) ? 'Admin' : 'Ordinary', state: state(u), roles: [...(held.get(u.id) ?? [])].sort(), teams: groups && (teams.get(u.id) ?? 0) });
  const order = Object.keys(SAME_ADVICE), rows = together(users, read(d, 'organisation')).flatMap(({ accounts, byAddress }): SamePerson[] => {
    const all = accounts.map(account).sort((a, b) => ['Ordinary', 'Admin', 'Guest'].indexOf(a.type) - ['Ordinary', 'Admin', 'Guest'].indexOf(b.type) || a.email.localeCompare(b.email)), on = all.filter((a) => a.state !== 'Turned off'), ordinary = all.filter((a) => a.type === 'Ordinary');
    const row = (advice: SameAdvice, look: SameAccount, why: string): SamePerson[] => [{ id: all[0]!.id, name: (ordinary[0] ?? all[0]!).name, advice, why, accounts: all, look, byAddress }];
    const most = (l: SameAccount[]) => [...l].sort((a, b) => b.roles.length - a.roles.length || (b.teams ?? 0) - (a.teams ?? 0))[0]!, reach = (a: SameAccount) => [a.roles.length && `the role ${a.roles.join(', ')}`, a.teams && n(a.teams, 'team or group', 'teams and groups')].filter(Boolean).join(' and '), kind = (a: SameAccount) => (a.type === 'Guest' ? 'guest account' : a.type === 'Admin' ? 'admin account' : 'other account');
    if (ordinary.length && ordinary.every((a) => a.state === 'Turned off') && on.length) { const x = most(on), r = reach(x); return row('Still open', x, `The ordinary account is turned off. The ${kind(x)} ${x.state === 'Invited' ? 'can still be opened with the invitation' : 'still works'}${r ? `, with ${r}` : ''}.`); }
    if (on.length < 2) return [];
    const inside = on.filter((a) => a.type !== 'Guest'), admins = on.filter((a) => a.roles.length), outside = admins.filter((a) => a.type === 'Guest');
    if (outside.length && inside.length) { const x = most(outside); return row('Role on a guest account', x, `The guest account has the role ${x.roles.join(', ')}, and the person also has an account in your organisation.`); }
    const daily = admins.find((a) => a.type === 'Ordinary'); if (daily && admins.some((a) => a.type === 'Admin')) return row('Role on both', daily, `The everyday account has the role ${daily.roles.join(', ')}, next to the admin account.`);
    const home = on.find((a) => a.type === 'Guest' && isPrivateMail(homeDomain(a.email) ?? '')); if (home && inside.length) return row('Private address', home, `Also invited with ${homeDomain(home.email)}.${home.teams ? ` That account is in ${n(home.teams, 'team or group', 'teams and groups')}.` : ''}`);
    // Admin accounts are used seldom, so being quiet says little about them.
    const quiet = on.filter((a) => a.type !== 'Admin' && ['Not used', 'Invited'].includes(a.state)); if (quiet.length && on.some((a) => a.type !== 'Admin' && a.state === 'In use')) { const x = most(quiet); return row('Probably replaced', x, x.state === 'Invited' ? 'One account is in use. The other is an invitation that nobody has accepted.' : `One account is in use. Nobody has signed in with the other for ${inactiveDays} days.`); }
    const two = on.filter((a) => a.type === 'Ordinary'); if (two.length > 1) return row('Check who it is', two[1]!, `${two.length} ordinary accounts with the same name.`);
    if (inside.length > 1 && !on.some((a) => a.type === 'Guest')) return row('As it should be', inside.find((a) => a.type === 'Admin')!, 'One account for every day and one for administration.');
    return row('Two ways in', on.find((a) => a.type === 'Guest') ?? on[1]!, inside.length ? 'An account in your organisation and a guest account.' : 'Guest accounts from more than one place.');
  });
  if (d.users.status === 'partial') gaps.push('Not all accounts could be read, so some can be missing here.');
  if (!roles) gaps.push('Admin roles could not be read, so a role on the wrong account is not seen.'); else if (d.roleAssignments.status === 'partial') gaps.push('Not all admin roles could be read, so a role on the wrong account can be missing.');
  if (!groups) gaps.push('Teams and groups could not be read, so the number of teams is not known.');
  if (users.length && users.every((u) => u.lastSignIn === undefined)) gaps.push('Sign-in activity could not be read, so accounts that nobody uses are not marked.');
  return { rows: rows.sort((a, b) => order.indexOf(a.advice) - order.indexOf(b.advice) || b.look.roles.length - a.look.roles.length || (b.look.teams ?? 0) - (a.look.teams ?? 0) || a.name.localeCompare(b.name)), gaps };
}

/** Other accounts that seem to belong to the same person and still work. For someone who leaves. */
export function otherAccounts(d: Datasets, id: string): { name: string; start: string; email: string }[] {
  const users = read(d, 'users') ?? [], mine = together(users, read(d, 'organisation')).find((g) => g.accounts.some((u) => u.id === id));
  return (mine?.accounts ?? []).filter((u) => u.id !== id && u.accountEnabled).map((u) => ({ name: u.displayName, email: u.userPrincipalName, start: `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}` }));
}
