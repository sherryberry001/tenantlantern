import { daysSince, isInactive, isPrivileged, n } from './controls/helpers';
import { homeDomain, isPrivateMail } from './outside';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
/** Ordinary programs that attackers have used after taking over an account. Only application IDs that at least three independent public sources name, or that the maker publishes. The descriptions are our own. */
const COPIES_MAIL = 'can copy a whole mailbox', FINDS_PEOPLE = 'collects contacts', COPIES_FILES = 'can copy all files a person can open';
const ABUSED: Record<string, string> = {
  'ff8d92dc-3d82-41d6-bcbd-b9174d163620': COPIES_MAIL, '2ef68ccc-8a4d-42ff-ae88-2d7bb89ad139': COPIES_MAIL, 'e9a7fea1-1cc0-4cd9-a31b-9137ca5deedd': COPIES_MAIL, '946c777c-bc85-489e-b034-392389ae23d6': COPIES_MAIL, '77468577-4f6e-40e7-b745-11d3d0c28095': COPIES_MAIL, '179d5108-412b-4c95-8e34-06786784ab39': COPIES_MAIL, '62db40a4-2c7e-4373-a609-eda138798962': COPIES_MAIL,
  'b15665d9-eda6-4092-8539-0eec376afd59': COPIES_FILES, '4761b959-9780-4c2d-87a3-512b4638f767': COPIES_FILES,
  'a43e5392-f48b-46a4-a0f1-098b5eeb4757': FINDS_PEOPLE, '858d7e42-35f0-44b7-9033-df309239a47f': FINDS_PEOPLE, '497ac034-5120-4c1a-929a-0351f5c09918': FINDS_PEOPLE, 'caffae8c-0882-4c81-9a27-d1803af53a40': FINDS_PEOPLE,
  'a245e8c0-b53c-4b67-9b45-751d1dff8e6b': 'can send mail to many people at once',
};
const PRODUCTS = /^(?:microsoft|msft|ms|office ?365|o365|office|outlook|onedrive|sharepoint|teams|azure|entra|defender|intune|exchange)(?![\p{L}\p{N}])/u, OWN_WORD = /(?<!\p{L})microsoft(?!\p{L})/u;
/** Names of a function, not of a person. English, Swedish, Norwegian, Danish and German. */
const FUNCTION = new Set('it support helpdesk servicedesk service help desk admin administrator security säkerhet sikkerhet sicherheit microsoft office teams payroll lön löner lønn løn salary hr personal finance ekonomi økonomi accounting accounts payable receivable invoice invoices faktura fakturor buchhaltung ceo cfo cto vd direktør board styrelse reception info kontakt contact team department avdelning account konto'.split(' '));
const RECENT = 90, NEAR = 5;

export type PretendKind = 'App used by attackers' | 'Looks like Microsoft' | 'Domain like yours' | 'Domain like a partner' | 'Same name as an administrator' | 'Same name as a colleague' | 'Name of a function';
export type PretendLevel = 'High' | 'Medium' | 'Low';
export const PRETEND_NEXT: Record<PretendKind, string> = {
  'App used by attackers': 'Ask who uses it. If someone does, and it is allowed, all is well. If nobody knows, turn it off and treat it as a sign of an account that was taken over.',
  'Looks like Microsoft': 'Look up the application ID and who approved it. Turn it off if nobody can explain it.',
  'Domain like yours': 'Call the person who invited them. If nobody knows the account, turn it off and look at what it could open.',
  'Domain like a partner': 'Call your contact at the partner, on a number you already had. One of the two spellings may be false.',
  'Same name as an administrator': 'Ask the administrator, by phone or in person, if the account is theirs. Never ask through the account itself.',
  'Same name as a colleague': 'Ask the colleague, by phone or in person, if the account is theirs.',
  'Name of a function': 'Find out who uses it, and give it a name with the person and the company. In Teams and in search, people mostly see the name.',
};
export interface Pretender { id: string; start: string; name: string; /** Address or application ID. */ sub: string; type: 'App' | 'Guest'; kind: PretendKind; level: PretendLevel; why: string; /** undefined when it could not be read. */ last: string | null | undefined; reaches: string[] }
export interface Pretenders { rows: Pretender[]; count: Record<PretendLevel, number>; gaps: string[] }

const SAME: [RegExp, string][] = [[/[а]/g, 'a'], [/[е]/g, 'e'], [/[о0]/g, 'o'], [/[р]/g, 'p'], [/[с]/g, 'c'], [/[х]/g, 'x'], [/[іi1|]/g, 'l'], [/5/g, 's'], [/rn/g, 'm'], [/vv/g, 'w']];
/** The same text for everything that looks the same on a screen: 0 and o, 1 and l, rn and m, and Cyrillic letters. */
export const lookOf = (s: string) => SAME.reduce((x, [from, to]) => x.replace(from, to), s.toLowerCase());
/** One letter added, taken away or changed, or two next to each other that changed places. */
export function oneApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  if (a.length !== b.length) { const [long, short] = a.length > b.length ? [a, b] : [b, a]; return long.slice(i + 1) === short.slice(i); }
  return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
const label = (domain: string) => { const p = domain.split('.'); return p.length > 2 && p.at(-2)!.length <= 3 ? p.at(-3)! : p.at(-2) ?? domain; };
/** Whether a domain is made to be taken for another one. */
export function domainLike(domain: string, other: string): boolean {
  if (domain === other || domain.endsWith(`.${other}`) || other.endsWith(`.${domain}`)) return false; const a = label(domain), b = label(other);
  return a !== b && b.length >= NEAR && (lookOf(a) === lookOf(b) || oneApart(a, b));
}
const words = (s: string) => s.toLowerCase().replace(/[([{].*?[)\]}]/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !['adm', 'admin', 'ext', 'extern', 'external', 'guest'].includes(w));
const same = (s: string) => { const w = words(s); return w.length > 1 && w.length < 5 ? [...w].sort().join(' ') : null; };
const isFunction = (s: string) => { const w = s.toLowerCase().normalize('NFC').split(/[^\p{L}]+/u).filter(Boolean); return w.length > 0 && w.every((x) => FUNCTION.has(x)); };

/** Guests and apps that can be taken for something else. A name proves nothing, so every row is a question. null when neither users nor apps could be read. */
export function pretenders(d: Datasets, now: Date, inactiveDays: number): Pretenders | null {
  const users = read(d, 'users'), sps = read(d, 'servicePrincipals'), org = read(d, 'organisation'), roles = read(d, 'roleAssignments'), groups = read(d, 'groups'), mine = read(d, 'applications'), gaps: string[] = [], rows: Pretender[] = []; if (!users && !sps) return null;
  const signIns = read(d, 'appSignIns'), seen = new Map((signIns ?? []).map((s) => [s.appId, s.last])), own = new Set((mine ?? []).map((a) => a.appId));
  for (const s of sps ?? []) {
    if (s.microsoftFirstParty || !s.accountEnabled) continue; const abused = ABUSED[s.appId.toLowerCase()], last = seen.has(s.appId) ? seen.get(s.appId)! : d.appSignIns?.status === 'ok' ? null : undefined, days = last ? daysSince(last, now) : null, quiet = last !== undefined && (days === null || days > inactiveDays);
    const base = { id: s.id, start: `app:${s.id}`, name: s.displayName, sub: s.appId, type: 'App' as const, last, reaches: [...new Set([...s.applicationPermissions, ...s.tenantWideScopes])] };
    if (abused) { rows.push({ ...base, kind: 'App used by attackers', level: quiet ? 'Medium' : 'High', why: `An ordinary program that ${abused}. Attackers have used it after taking over an account${last === undefined ? '' : days === null ? '. No sign-in is recorded here' : `. Last used ${n(days, 'day')} ago`}` }); continue; }
    // Your own apps can be called what you like. Without the list of them, nobody can tell them apart.
    if (own.has(s.appId) || s.verifiedPublisher || !mine) continue; const name = s.displayName.toLowerCase(), disguised = !PRODUCTS.test(name) && lookOf(name).split(/[^\p{L}]+/u).some((w) => ['mlcrosoft', 'outlook', 'sharepolnt', 'onedrlve'].includes(w)) && !/microsoft|outlook|sharepoint|onedrive/.test(name);
    if (disguised) rows.push({ ...base, kind: 'Looks like Microsoft', level: 'High', why: 'The name is spelled to look like a Microsoft product' });
    else if (PRODUCTS.test(name) || OWN_WORD.test(name)) rows.push({ ...base, kind: 'Looks like Microsoft', level: base.reaches.length && !quiet ? 'Medium' : 'Low', why: `Named like a Microsoft product, but ${s.publisher ? `the publisher is ${s.publisher}, which is not verified` : 'has no verified publisher'}` });
  }

  const held = new Map<string, string[]>(); for (const r of roles ?? []) held.set(r.principalId, [...(held.get(r.principalId) ?? []), r.roleName]);
  const admin = new Set((roles ?? []).filter((r) => isPrivileged(r.roleId)).map((r) => r.principalId)), spaces = new Map<string, string[]>(); for (const g of groups ?? []) for (const id of new Set([...g.guestIds, ...(g.memberIds ?? [])])) spaces.set(id, [...(spaces.get(id) ?? []), g.displayName]);
  const outside = (u: DirectoryUser) => u.userType === 'Guest' || homeDomain(u.userPrincipalName) !== null, inside = new Map<string, DirectoryUser>();
  for (const u of users ?? []) { const k = outside(u) || !u.accountEnabled || u.kind ? null : same(u.displayName); if (k && (!inside.has(k) || admin.has(u.id))) inside.set(k, u); }
  const domains = (org?.domains ?? []).filter((x) => !x.endsWith('.onmicrosoft.com')), from = new Map<string, number>(); for (const u of users ?? []) { const h = homeDomain(u.userPrincipalName); if (h) from.set(h, (from.get(h) ?? 0) + 1); }
  for (const u of users ?? []) {
    if (!outside(u) || !u.accountEnabled) continue; const home = homeDomain(u.userPrincipalName), twin = inside.get(same(u.displayName) ?? ''), like = home && domains.find((x) => domainLike(home, x)), young = (daysSince(u.createdDateTime, now) ?? Infinity) <= RECENT, fresh = young ? '. Invited in the last 90 days' : '';
    // Of two spellings, the one with fewer people is the odd one.
    const partner = home && !like && !isPrivateMail(home) ? [...from].find(([x, c]) => domainLike(home, x) && !isPrivateMail(x) && c > from.get(home)!) : undefined, reaches = [...(held.get(u.id) ?? []), ...(spaces.get(u.id) ?? [])];
    const add = (kind: PretendKind, level: PretendLevel, why: string) => rows.push({ id: u.id, start: `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`, name: u.displayName, sub: u.userPrincipalName, type: 'Guest', kind, level, why: why + fresh, last: u.lastSignIn, reaches });
    if (like) add('Domain like yours', 'High', `Comes from ${home}, which is easy to take for ${like}`);
    else if (partner) add('Domain like a partner', 'High', `Comes from ${home}, which is easy to take for ${partner[0]}, where ${n(partner[1], 'guest comes', 'guests come')} from`);
    else if (twin && admin.has(twin.id) && !domains.includes(home ?? '')) add('Same name as an administrator', 'High', `Has the same name as ${twin.displayName}, who has an admin role. It can be the same person, or someone who wants to be taken for them`);
    else if (twin && !domains.includes(home ?? '')) add('Same name as a colleague', young && isPrivateMail(home ?? '') ? 'Medium' : 'Low', `Has the same name as someone who works here${isPrivateMail(home ?? '') ? ', but a private address' : ''}`);
    else if (isFunction(u.displayName)) add('Name of a function', held.has(u.id) || !isInactive(u, now, inactiveDays) ? 'Medium' : 'Low', `Called "${u.displayName}", so people here can think it is your own`);
  }
  const order: PretendLevel[] = ['High', 'Medium', 'Low']; rows.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || Number(a.type === 'Guest') - Number(b.type === 'Guest') || b.reaches.length - a.reaches.length || a.name.localeCompare(b.name));
  if (!users) gaps.push('Users could not be read, so only apps are checked.'); else if (d.users.status !== 'ok') gaps.push('Not all accounts could be read, so some can be missing.');
  if (!sps) gaps.push('Apps could not be read, so only guests are checked.'); else if (!mine) gaps.push('Your own app registrations could not be read, so names that look like Microsoft are not checked.');
  if (users && !org) gaps.push('Your domains could not be read, so guests from a similar domain are not found.'); if (users && !roles) gaps.push('Admin roles could not be read, so a guest with the name of an administrator is only shown as a colleague.');
  return { rows, count: Object.fromEntries(order.map((l) => [l, rows.filter((r) => r.level === l).length])) as Record<PretendLevel, number>, gaps };
}
