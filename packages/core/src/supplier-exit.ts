import type { LeaverStep } from './access-person';
import { isInactive, n } from './controls/helpers';
import { exitLetter, type Lang } from './letters';
import { homeDomain, isPrivateMail } from './outside';
import { closeOutsideScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
/** Parts of a domain that say nothing about the company, as in contoso.co.uk. */
const GENERAL = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu']), SHORT = 4, SUGGEST = 3;

export interface ExitPerson { id: string; start: string; name: string; email: string; state: 'On' | 'Waiting' | 'Off'; last: string | null | undefined; roles: string[]; teams: number; /** Why the script leaves the account alone. */ byHand: string | null }
export interface ExitApp { id: string; name: string; why: string; permissions: string[]; /** Only the name points to them. */ guess: boolean }
export interface SupplierExit {
  domain: string; people: ExitPerson[]; teams: { id: string; name: string; people: number }[]; apps: ExitApp[];
  steps: LeaverStep[]; script: string | null; scripted: number; letter: string; gaps: string[];
}

/** The word in a domain that is most likely the company: contoso in eu.contoso.co.uk. null when it is too short to look for. */
export function companyWord(domain: string): string | null {
  const parts = domain.toLowerCase().split('.').slice(0, -1); while (parts.length > 1 && GENERAL.has(parts.at(-1)!)) parts.pop();
  const word = (parts.at(-1) ?? '').replace(/[^\p{L}\p{N}]/gu, ''); return word.length >= SHORT ? word : null;
}
/** True when the word is a whole word in the name, also when the name writes it in two. */
export function namesCompany(name: string | null, word: string): boolean {
  const parts = (name ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return parts.some((_, i) => { let s = ''; for (const p of parts.slice(i)) { s += p; if (s === word) return true; if (s.length > word.length) break; } return false; });
}

/** Everything a company still has here, and the order to close it in. null when users could not be read or nobody comes from there. */
export function supplierExit(d: Datasets, domain: string, now: Date, inactiveDays: number, lang: Lang = 'en'): SupplierExit | null {
  const key = domain.toLowerCase(), all = read(d, 'users'); if (!all || isPrivateMail(key)) return null;
  const mine = all.filter((u) => homeDomain(u.userPrincipalName) === key); if (!mine.length) return null;
  const users = new Map(all.map((u) => [u.id, u])), ids = new Set(mine.map((u) => u.id)), gaps: string[] = [], roles = read(d, 'roleAssignments'), groups = read(d, 'groups'), apps = read(d, 'applications'), sps = read(d, 'servicePrincipals'), policies = read(d, 'caPolicies'), mail = read(d, 'mailDomains');
  const outside = (u: DirectoryUser) => u.userType === 'Guest' || homeDomain(u.userPrincipalName) !== null, inside = (id: string) => { const u = users.get(id); return !!u && !u.kind && u.accountEnabled && !outside(u) && !isInactive(u, now, inactiveDays); };
  const held = new Map<string, string[]>(); for (const r of roles ?? []) if (ids.has(r.principalId)) held.set(r.principalId, [...(held.get(r.principalId) ?? []), r.roleName]);
  const spaces = (groups ?? []).map((g) => ({ g, here: new Set([...g.guestIds, ...(g.memberIds ?? []), ...(g.ownerIds ?? [])].filter((x) => ids.has(x))) })).filter((x) => x.here.size).sort((a, b) => b.here.size - a.here.size || a.g.displayName.localeCompare(b.g.displayName));
  const line = (u: DirectoryUser) => ({ name: u.displayName, start: start(u) }), start = (u: DirectoryUser) => `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`;

  const known = d.roleAssignments.status === 'ok';
  const people = mine.map((u): ExitPerson => ({
    id: u.id, start: start(u), name: u.displayName, email: u.userPrincipalName, state: !u.accountEnabled ? 'Off' : u.externalUserState === 'PendingAcceptance' ? 'Waiting' : 'On', last: u.lastSignIn, roles: held.get(u.id) ?? [], teams: spaces.filter((s) => s.here.has(u.id)).length,
    byHand: !u.accountEnabled ? null : held.has(u.id) ? 'Has an admin role. Take that away first' : u.kind ? 'Marked as an account that is not a person. Find out what uses it' : null,
  })).sort((a, b) => b.roles.length - a.roles.length || ['On', 'Waiting', 'Off'].indexOf(a.state) - ['On', 'Waiting', 'Off'].indexOf(b.state) || b.teams - a.teams || a.name.localeCompare(b.name));
  const on = people.filter((p) => p.state !== 'Off'), ready = known ? on.filter((p) => !p.byHand) : [], admins = on.filter((p) => p.roles.length);

  // Nobody inside is left to let people in or remove them.
  const alone = spaces.filter(({ g }) => g.ownerIds?.some((o) => ids.has(o)) && !g.ownerIds.some(inside)).map(({ g }) => ({ g, next: (g.memberIds ?? []).filter(inside).map((id) => users.get(id)!.displayName).sort((a, b) => a.localeCompare(b)).slice(0, SUGGEST) }));
  const word = companyWord(key), owned = new Set((apps ?? []).filter((a) => a.ownerIds?.some((o) => ids.has(o))).map((a) => a.appId)), found: ExitApp[] = [];
  for (const s of (sps ?? []).filter((x) => !x.microsoftFirstParty && x.accountEnabled)) {
    const own = owned.has(s.appId), pub = !!word && namesCompany(s.publisher, word), name = !!word && namesCompany(s.displayName, word); if (!own && !pub && !name) continue;
    found.push({ id: s.id, name: s.displayName, why: own ? 'Someone from there owns it' : pub ? `The publisher is ${s.publisher}` : 'The name looks like theirs', permissions: s.applicationPermissions, guess: !own });
  }
  found.sort((a, b) => Number(a.guess) - Number(b.guess) || b.permissions.length - a.permissions.length || a.name.localeCompare(b.name));
  const senders = (mail ?? []).flatMap((m) => m.spf.flatMap((s) => s.split(/\s+/)).map((x) => /^[+?~-]?include:(.+)$/i.exec(x)?.[1]?.toLowerCase()).filter((x): x is string => !!x && (x === key || x.endsWith(`.${key}`) || (!!word && companyWord(x) === word))).map((x) => ({ domain: m.domain, include: x })));
  const exceptions = (policies ?? []).filter((p) => p.state !== 'disabled' && p.excludeUsers.some((u) => ids.has(u)));

  const steps: LeaverStep[] = [], step = (title: string, why: string, items: LeaverStep['items'] = [], urgent = false) => steps.push({ title, why, items, urgent });
  if (admins.length) step('Take away the admin roles', 'Do this before anything else. Check that someone of your own can do what they did.', admins.map((p) => ({ name: p.name, start: p.start, detail: p.roles.join(', ') })), true);
  if (alone.length) step('Give these teams an owner of your own', 'Only people from outside, or nobody who is still active, own them today.', alone.map(({ g, next }) => ({ name: g.displayName, start: `group:${g.id}`, ...(next.length ? { detail: `Perhaps ${next.join(', ')}` } : {}) })), true);
  if (on.length) step(`Turn off ${n(on.length, 'account')}`, `They cannot sign in any more, but nothing is lost and it is easy to undo.${ready.length && ready.length < on.length ? ' The script takes the ones without an admin role.' : ''}`, on.map((p) => line(users.get(p.id)!)), true);
  if (found.length) step('Decide about these apps', 'An app keeps working when the people are gone. Check what it does before you turn it off. A name that looks alike proves nothing.', found.map((a) => ({ name: a.name, start: `app:${a.id}`, detail: a.why })));
  if (senders.length) step('Stop them from sending mail in your name', 'Your SPF record still allows it. Take it away when they no longer send for you.', senders.map((s) => ({ name: `${s.domain}: include:${s.include}`, start: null })));
  if (exceptions.length) step('Remove them as exceptions from sign-in policies', 'The exception stays in the policy when the account is turned off.', exceptions.map((p) => ({ name: p.displayName, start: null })));
  step('Check what Lantern cannot see', 'Files shared with a link, passwords they know, VPN and remote support, other systems, keys and equipment, and what the contract says about your data.');
  step('Delete the accounts after a month', 'If nobody has missed anything. Microsoft 365 keeps a deleted account for 30 days.');

  if (d.users.status !== 'ok') gaps.push('Not everything about users could be read, so someone can be missing.');
  if (!known) gaps.push('Not all admin roles could be read, so there is no script. Check the roles of each account first.');
  if (!groups) gaps.push('Teams and groups could not be read.'); else if (d.groups.status !== 'ok' || groups.some((g) => !g.memberIds || !g.ownerIds)) gaps.push('Not all teams, members or owners could be read, so a team can be missing.');
  if (!sps || !apps) gaps.push('Not all apps could be read, so an app can be missing.'); if (!mail) gaps.push('Email records could not be read.'); if (!policies) gaps.push('Sign-in policies could not be read.');
  return { domain: key, people, teams: spaces.map(({ g, here }) => ({ id: g.id, name: g.displayName, people: here.size })), apps: found, steps, script: closeOutsideScript(ready.map((p) => p.id)), scripted: ready.length, letter: exitLetter(lang, on.map((p) => p.name), found.filter((a) => !a.guess).map((a) => a.name)), gaps };
}
