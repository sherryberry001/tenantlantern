import { daysSince, isPrivileged, SYNC_ROLE } from './controls/helpers';
import { TEST_EVERY } from './emergency-access';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser, Organisation } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k]?.status) ? (d[k].data as DatasetMap[K] | null) : null);
/** Words for a job or a place, in English and Swedish. Test and demo are left out, since those are not for daily work. */
const WORDS = ['administrators', 'administrator', 'administratör', 'admins', 'admin', 'adm', 'it', 'support', 'help', 'service', 'desk', 'global', 'root', 'super', 'system', 'sys', 'tech', 'teknik', 'drift', 'office', 'microsoft', 'cloud', 'azure', 'tenant', 'user', 'account', 'konto', 'shared', 'delad', 'gemensam', 'team', 'department', 'avdelning', 'info', 'kontakt', 'contact', 'reception', 'security', 'operations', 'ops', 'infra', 'network', 'server', 'msp', 'partner', 'external', 'extern', 'consultant', 'konsult', 'intune', 'exchange', 'sharepoint', 'master', 'local'];
const GENERIC = new RegExp(`^(?:${WORDS.join('|')})+$`);
const letters = (s: string) => s.toLowerCase().normalize('NFC').replace(/[mo]365/g, '').replace(/[^\p{L}]/gu, '');
export const orgWords = (o: Organisation | null) => [...new Set([o?.displayName ?? '', ...(o?.domains ?? []).map((x) => x.split('.')[0]!)].flatMap((x) => x.split(/[^\p{L}]+/u)).map(letters).filter((w) => w.length > 2 && !GENERIC.test(w)))].sort((a, b) => b.length - a.length);
/** True when neither the name nor the sign-in name says who it is, such as "IT Admin". The name of the organisation does not count. */
export function namesNobody(u: Pick<DirectoryUser, 'displayName' | 'userPrincipalName'>, org: Organisation | null): boolean {
  const words = orgWords(org);
  return [u.displayName, u.userPrincipalName.split('@')[0]!].every((s) => GENERIC.test(words.reduce((x, w) => x.replaceAll(w, ''), letters(s))));
}

const AREAS: { what: string; /** The smallest built-in role for it. */ role: string; test: RegExp }[] = [
  { what: 'Admin roles', role: 'Privileged Role Administrator', test: / role\b(?!.*assignment)/ },
  { what: 'App permissions', role: 'Cloud Application Administrator, or Privileged Role Administrator for app permissions in Microsoft Graph', test: /app role assignment|delegated permission|Consent to application/ },
  { what: 'Apps and their secrets', role: 'Cloud Application Administrator', test: /application|service principal/ },
  { what: 'Conditional Access', role: 'Conditional Access Administrator', test: /conditional access|security defaults/ },
  { what: 'Settings for users and guests', role: 'Privileged Role Administrator', test: /authorization policy/ },
  { what: 'Sign-in methods', role: 'Authentication Administrator, or Privileged Authentication Administrator for administrators', test: /security info/ },
  { what: 'Teams and groups', role: 'Groups Administrator', test: /group/ },
  { what: 'Accounts', role: 'User Administrator', test: /user|account/i },
];
export interface SharedAdmin { id: string; start: string; name: string; email: string; roles: string[]; /** Someone has marked it as shared. Otherwise it is a guess from the name. */ marked: boolean; last: string | null | undefined; /** Changes in the audit log. null when it was not read. */ changes: number | null; used: { what: string; count: number; role: string }[] }
export interface SharedAdmins { rows: SharedAdmin[]; gaps: string[] }

/** Administrators that several people may use, so that the log cannot say who did what. null when users or roles could not be read. */
export function sharedAdmins(d: Datasets, now: Date): SharedAdmins | null {
  const users = read(d, 'users'), roles = read(d, 'roleAssignments'), log = read(d, 'directoryChanges'), org = read(d, 'organisation'), gaps: string[] = []; if (!users || !roles) return null;
  const rows = users.flatMap((u): SharedAdmin[] => {
    const mine = roles.filter((r) => r.principalId === u.id);
    if (!u.accountEnabled || u.userType === 'Guest' || (u.kind && u.kind !== 'shared') || !mine.some((r) => isPrivileged(r.roleId)) || mine.some((r) => r.roleId === SYNC_ROLE)) return [];
    if (!u.kind && !namesNobody(u, org)) return [];
    // Taking away a sign-in method of your own is not administration.
    const did = log?.filter((e) => !e.app && e.byId === u.id && e.activity !== 'User deleted security info') ?? null, idle = daysSince(u.lastSignIn, now);
    // Nobody uses it, so it is not shared. The advice on unused and emergency accounts covers it.
    if (!u.kind && !did?.length && u.lastSignIn !== undefined && (idle === null || idle >= TEST_EVERY)) return [];
    const count = new Map<(typeof AREAS)[number], number>(); for (const e of did ?? []) { const a = AREAS.find((x) => x.test.test(e.activity)); if (a) count.set(a, (count.get(a) ?? 0) + 1); }
    return [{ id: u.id, start: `user:${u.id}`, name: u.displayName, email: u.userPrincipalName, roles: [...new Set(mine.map((r) => r.roleName))].sort(), marked: u.kind === 'shared', last: u.lastSignIn, changes: did && did.length, used: [...count].map(([a, n]) => ({ what: a.what, count: n, role: a.role })).sort((a, b) => b.count - a.count || a.what.localeCompare(b.what)) }];
  });
  if (d.roleAssignments.status === 'partial') gaps.push('Not all admin roles could be read, so an account can be missing here.');
  if (!log) gaps.push('The audit log was not read, so Lantern cannot say what the accounts have been used for.');
  else if (d.directoryChanges.status === 'partial') gaps.push('Not every event in the audit log was read, so there can be more changes.');
  return { rows: rows.sort((a, b) => (b.changes ?? 0) - (a.changes ?? 0) || a.name.localeCompare(b.name)), gaps };
}
