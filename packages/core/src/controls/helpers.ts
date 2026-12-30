import type { CaPolicy, Control, DatasetKey, DirectoryUser, EntityRef, Evidence, Outcome } from '../types';

export const DAY = 86_400_000;
export const learn = (path: string) => `https://learn.microsoft.com/en-us/${path}`;

/** Keeps each control's evaluate() typed to its own datasets while the library stays a plain list. */
export function define<K extends DatasetKey>(c: Control<K>): Control {
  return c as unknown as Control;
}

export const outcome = (
  status: Outcome['status'], summary: string, evidence: Evidence[], affected: EntityRef[] = [],
): Outcome => ({ status, summary, evidence, affected });

export const daysSince = (iso: string | null | undefined, now: Date) =>
  iso ? Math.floor((now.getTime() - new Date(iso).getTime()) / DAY) : null;
export const daysUntil = (iso: string, now: Date) => Math.ceil((new Date(iso).getTime() - now.getTime()) / DAY);

export const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export const userRef = (u: DirectoryUser, detail?: string): EntityRef => ({
  type: u.userType === 'Guest' ? 'guest' : 'user', id: u.id, name: u.displayName, detail: detail ?? u.userPrincipalName,
});

/** Inactive means no sign-in within the window. Accounts younger than the window are never inactive. */
export function isInactive(u: DirectoryUser, now: Date, days: number): boolean {
  if (u.lastSignIn === undefined) return false; // unknown activity is not inactivity
  if ((daysSince(u.createdDateTime, now) ?? 0) < days) return false;
  const seen = daysSince(u.lastSignIn, now);
  return seen === null || seen >= days;
}
export const lastSeen = (u: DirectoryUser, now: Date) => {
  const d = daysSince(u.lastSignIn, now);
  return d === null ? 'No recorded sign-in' : `Last sign-in ${n(d, 'day')} ago`;
};

/** Built-in role template IDs with broad control over identity, security or data. */
export const PRIVILEGED_ROLES: Record<string, string> = {
  '62e90394-69f5-4237-9190-012177145e10': 'Global Administrator',
  'e8611ab8-c189-46e8-94e1-60213ab1f814': 'Privileged Role Administrator',
  '7be44c8a-adaf-4e2a-84d6-ab2649e08a13': 'Privileged Authentication Administrator',
  '194ae4cb-b126-40b2-bd5b-6091b380977d': 'Security Administrator',
  'b1be1c3e-b65d-4f19-8427-f6fa0d97feb9': 'Conditional Access Administrator',
  '9b895d92-2cd3-44c7-9d02-a6ac2d5ea5c3': 'Application Administrator',
  '158c047a-c907-4556-b7ef-446551a6b5f7': 'Cloud Application Administrator',
  '29232cdf-9323-42fd-ade2-1d097af3e4de': 'Exchange Administrator',
  'f28a1f50-f6e7-4571-818b-6a12f2af6b6c': 'SharePoint Administrator',
  'fe930be7-5e62-47db-91af-98c3a49a38b1': 'User Administrator',
  'c4e39bd9-1100-46d3-8c65-fb160da0071f': 'Authentication Administrator',
  '3a2c62db-5318-420d-8d74-23affee5d9d5': 'Intune Administrator',
  '8ac3fc64-6eca-42ea-9e69-59f4c7b60eb2': 'Hybrid Identity Administrator',
};
export const GLOBAL_ADMIN = '62e90394-69f5-4237-9190-012177145e10';
/** Runs Microsoft Entra Connect. MFA stops it, and then no account is synced any more. */
export const SYNC_ROLE = 'd29b2b05-8046-44ba-8758-1e26182fcf32', PHONE = new Set(['mobilePhone', 'alternateMobilePhone', 'officePhone', 'sms', 'voice']);
export const isPrivileged = (roleId: string) => roleId in PRIVILEGED_ROLES;

/** Application permissions that give tenant-wide control or tenant-wide access to content. */
export const HIGH_RISK_APP_PERMISSIONS = new Set([
  'RoleManagement.ReadWrite.Directory', 'AppRoleAssignment.ReadWrite.All', 'Application.ReadWrite.All',
  'Directory.ReadWrite.All', 'User.ReadWrite.All', 'Group.ReadWrite.All', 'Mail.ReadWrite', 'Mail.Send', 'Mail.Read',
  'Files.ReadWrite.All', 'Files.Read.All', 'Sites.FullControl.All', 'Sites.ReadWrite.All', 'Sites.Read.All',
  'Policy.ReadWrite.ConditionalAccess', 'full_access_as_app',
]);
export const HIGH_RISK_SCOPES = new Set([
  'Mail.ReadWrite', 'Mail.Send', 'Mail.Read', 'Files.ReadWrite.All', 'Files.Read.All', 'Sites.ReadWrite.All',
  'Sites.FullControl.All', 'Directory.ReadWrite.All', 'Directory.AccessAsUser.All', 'User.ReadWrite.All', 'Group.ReadWrite.All',
]);

const allClients = (p: CaPolicy) =>
  p.clientAppTypes.includes('all') || (p.clientAppTypes.includes('browser') && p.clientAppTypes.includes('mobileAppsAndDesktopClients'));

/** True only if the policy cannot be satisfied without MFA. "MFA or compliant device" does not qualify. */
export function requiresMfa(p: CaPolicy): boolean {
  const mfa = p.grantControls.includes('mfa') || !!p.authenticationStrength;
  const others = p.grantControls.filter((g) => g !== 'mfa').length > 0;
  return mfa && (!others || p.grantOperator === 'AND');
}
export const isBaseline = (p: CaPolicy) =>
  p.includeApps.includes('All') && allClients(p) && !p.narrowed && !p.signInRiskLevels.length &&
  !p.userRiskLevels.length && !p.transferMethods.length;
export const coversAllUsers = (p: CaPolicy) => p.includeUsers.includes('All');
export const policyRef = (p: CaPolicy, detail?: string): EntityRef => ({ type: 'policy', id: p.id, name: p.displayName, detail });
