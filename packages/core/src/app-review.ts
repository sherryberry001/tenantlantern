import { daysSince, HIGH_RISK_APP_PERMISSIONS, HIGH_RISK_SCOPES, isPrivileged, n } from './controls/helpers';
import { turnOffAppsScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets } from './types';

/** What each high-impact application permission lets the app do, without a user. */
export const APP_REACH: Record<string, string> = {
  'RoleManagement.ReadWrite.Directory': 'Give anyone any admin role', 'AppRoleAssignment.ReadWrite.All': 'Give any app any permission',
  'Application.ReadWrite.All': 'Change every app and add secrets to it', 'Directory.ReadWrite.All': 'Change users, groups and other directory data',
  'User.ReadWrite.All': 'Change every user', 'Group.ReadWrite.All': 'Change every group and its members',
  'Mail.ReadWrite': 'Read and change all mail', 'Mail.Send': 'Send mail as anyone', 'Mail.Read': 'Read all mail', full_access_as_app: 'Full access to all mailboxes',
  'Files.ReadWrite.All': 'Read and change every file', 'Files.Read.All': 'Read every file',
  'Sites.FullControl.All': 'Full control of every site', 'Sites.ReadWrite.All': 'Read and change every site', 'Sites.Read.All': 'Read every site',
  'Policy.ReadWrite.ConditionalAccess': 'Change Conditional Access',
};
/** The same for delegated scopes. The app then reaches what the signed-in user reaches. */
export const SCOPE_REACH: Record<string, string> = {
  'Mail.ReadWrite': 'Read and change the mail of its users', 'Mail.Send': 'Send mail as its users', 'Mail.Read': 'Read the mail of its users',
  'Files.ReadWrite.All': 'Read and change files its users can open', 'Files.Read.All': 'Read files its users can open',
  'Sites.ReadWrite.All': 'Read and change sites its users can open', 'Sites.FullControl.All': 'Control sites its users control',
  'Directory.ReadWrite.All': 'Change directory data its users can change', 'Directory.AccessAsUser.All': 'Do what its users can do in the directory',
  'User.ReadWrite.All': 'Change the users its users can change', 'Group.ReadWrite.All': 'Change the groups its users can change',
};

/** Microsoft Graph Command Line Tools. The scripts sign in with it, so turning it off would stop them halfway. */
export const SCRIPT_TOOL = '14d82eec-204b-4c2f-b7e8-296a70dab67e';

export type AppVerdict = 'Looks unused' | 'Turned off' | 'Partly used' | 'Not known' | 'In use';
const ORDER: AppVerdict[] = ['Looks unused', 'Turned off', 'Partly used', 'Not known', 'In use'];
export interface AppReviewRow {
  /** Service principal ID. */
  id: string; name: string; publisher: string | null; verdict: AppVerdict; reach: string[]; permissions: string[];
  /** The latest recorded sign-in of any kind. */
  last: string | null; credential: 'Valid' | 'Expired' | 'None' | 'Not visible'; owners: number | null; next: string;
}
export interface AppReview { rows: AppReviewRow[]; /** Apps that are not from Microsoft, with or without broad permissions. */ total: number; start: { apps: number; script: string } | null }

/** Apps with broad permissions, the safest to remove first. null when applications could not be read. */
export function appReview(d: Datasets, now: Date, inactiveDays: number): AppReview | null {
  // Assessments from before 0.23 have no appSignIns at all.
  const read = <K extends DatasetKey>(k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
  const sps = read('servicePrincipals'); if (!sps) return null;
  const signIns = read('appSignIns'), complete = d.appSignIns?.status === 'ok', seen = new Map((signIns ?? []).map((s) => [s.appId, s])), regs = new Map((read('applications') ?? []).map((a) => [a.appId, a])), roles = read('roleAssignments') ?? [];
  const recent = (iso: string | null | undefined) => { const x = daysSince(iso, now); return x !== null && x < inactiveDays; };
  const apps = sps.filter((s) => !s.microsoftFirstParty), ready: string[] = [];
  const rows = apps.flatMap((s): AppReviewRow[] => {
    const app = s.applicationPermissions.filter((p) => HIGH_RISK_APP_PERMISSIONS.has(p)), scopes = s.tenantWideScopes.filter((p) => HIGH_RISK_SCOPES.has(p));
    const held = [...new Set(roles.filter((r) => r.principalId === s.id && isPrivileged(r.roleId)).map((r) => r.roleName))];
    if (!app.length && !scopes.length && !held.length) return [];
    const reg = regs.get(s.appId), use = seen.get(s.appId), age = reg ? daysSince(reg.createdDateTime, now) : null;
    const credential = !reg ? 'Not visible' : !reg.credentials.length ? 'None' : reg.credentials.some((c) => new Date(c.endDateTime) > now) ? 'Valid' : 'Expired';
    const row = (verdict: AppVerdict, next: string): AppReviewRow[] => [{ id: s.id, name: s.displayName, publisher: s.publisher, verdict, reach: [...held.map((r) => `Admin role: ${r}`), ...app.map((p) => APP_REACH[p] ?? p), ...scopes.map((p) => SCOPE_REACH[p] ?? p)], permissions: [...new Set([...app, ...scopes])], last: use?.last ?? null, credential, owners: reg?.ownerCount ?? null, next }];
    if (!s.accountEnabled) return row('Turned off', 'It cannot sign in, but gets everything back if someone turns it on. Remove the permissions or delete it.');
    if (!signIns) return row('Not known', 'Sign-ins for apps were not read. Run a new assessment, or look in the sign-in log.');
    if (!use?.last && !complete) return row('Not known', 'Not all sign-ins could be read. Look in the sign-in log.');
    if (!recent(use?.last)) {
      if (age !== null && age < inactiveDays) return row('Not known', `Registered ${n(age, 'day')} ago. Too early to say.`);
      const first = [...(s.appId === SCRIPT_TOOL ? ['PowerShell scripts for Microsoft Graph sign in with it.'] : []), ...(!reg && !use?.last ? ['Check when it was added, it can be new.'] : []), ...(reg?.ownerCount === 0 ? ['It has no owner, so ask around first.'] : [])];
      if (!first.length) ready.push(s.id);
      return row('Looks unused', [...first, `Turn off sign-in, and delete it if nobody misses it in ${inactiveDays} days.`].join(' '));
    }
    const idle = [...(recent(use?.asApp) ? [] : app), ...(recent(use?.forUser) ? [] : scopes)];
    if (idle.length) return row('Partly used', `The app is used, but no recent sign-in needed ${[...new Set(idle)].join(', ')}. Ask the owner if it can go.`);
    const less = [...(app.some((p) => /^(Sites|Files)\./.test(p)) ? ['Sites.Selected can limit it to chosen sites.'] : []), ...(app.some((p) => p.startsWith('Mail.') || p === 'full_access_as_app') ? ['RBAC for Applications in Exchange can limit it to chosen mailboxes.'] : [])];
    return row('In use', less.join(' ') || 'Ask the owner if it can work with less.');
  });
  // Without a working credential nothing can be signing in with it, so those are the safest to start with.
  const live = (r: AppReviewRow) => (r.credential === 'Expired' || r.credential === 'None' ? 0 : 1);
  rows.sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || live(a) - live(b) || b.reach.length - a.reach.length || a.name.localeCompare(b.name));
  const script = turnOffAppsScript(ready);
  return { rows, total: apps.length, start: script ? { apps: ready.length, script } : null };
}
