import { coversAllUsers, isPrivileged, n, SYNC_ROLE } from './controls/helpers';
import type { CaPolicy, DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

// Assessments from before 0.24 have no policyGroups at all.
const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
/** Members of every group that is known. A group that is not in the map is not known. */
export function policyMembers(d: Datasets): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const g of read(d, 'groups') ?? []) if (g.memberIds) out.set(g.id, g.memberIds);
  for (const g of read(d, 'policyGroups') ?? []) if (g.memberIds) out.set(g.id, g.memberIds); else out.delete(g.id);
  return out;
}

export type Protection = 'Not protected' | 'Partly' | 'Not known' | 'Protected';
const ORDER: Protection[] = ['Not protected', 'Partly', 'Not known', 'Protected'];
export interface ProtectionRow { id: string; /** For the access view. */ start: string; name: string; email: string; type: 'Person' | 'Guest'; protection: Protection; why: string; /** The part of why to close, the same words for everyone behind it. */ hole: string; roles: string[]; /** null when it is not in the report. */ mfa: boolean | null; last: string | null | undefined }
export interface SignInProtection {
  rows: ProtectionRow[]; count: Record<Protection, number>;
  /** The reasons people are not fully protected, the most common first. */ holes: { why: string; people: number; admins: number }[];
  /** Protected by a policy, but the first one with the password can still register MFA. */ unregistered: number;
  /** Someone is let out of a policy that would protect them. */ exceptions: boolean;
}

/** Grants that a stolen password alone does not pass. */
const STRONG = new Set(['mfa', 'compliantDevice', 'domainJoinedDevice', 'block']);
export function strong(p: CaPolicy): boolean {
  const all = [...p.grantControls, ...(p.authenticationStrength ? ['mfa'] : [])], ok = all.filter((g) => STRONG.has(g));
  return p.grantOperator === 'AND' ? ok.length > 0 : ok.length > 0 && ok.length === all.length;
}
const how = (p: CaPolicy) => {
  if (p.grantControls.includes('block')) return 'blocks sign-in';
  const mfa = p.grantControls.includes('mfa') || !!p.authenticationStrength, device = p.grantControls.some((g) => g === 'compliantDevice' || g === 'domainJoinedDevice');
  return mfa && device ? (p.grantOperator === 'AND' ? 'asks for MFA and a managed device' : 'asks for MFA or a managed device') : mfa ? 'asks for MFA' : 'asks for a managed device';
};
/** What the policy leaves out. Empty means every sign-in. null means that it is about something else than signing in to apps. */
function limits(p: CaPolicy): string[] | null {
  if (!p.includeApps.length || p.includeApps.includes('None') || p.transferMethods.length) return null;
  const all = p.clientAppTypes.includes('all') || !p.clientAppTypes.length || (p.clientAppTypes.includes('browser') && p.clientAppTypes.includes('mobileAppsAndDesktopClients'));
  const apps = p.includeApps.map((a) => (a === 'Office365' ? 'Office 365' : a === 'MicrosoftAdminPortals' ? 'the admin portals' : null)), named = apps.filter((a) => a !== null), rest = apps.length - named.length;
  return [
    ...(p.includeApps.includes('All') ? [] : [`only for ${[...named, ...(rest ? [n(rest, named.length ? 'other app' : 'app')] : [])].join(' and ')}`]),
    ...(p.excludeApps.length ? [`not for ${n(p.excludeApps.length, 'app')}`] : []), ...(all ? [] : ['only for some kinds of programs']),
    ...(p.signInRiskLevels.length || p.userRiskLevels.length ? ['only when Microsoft sees a risk'] : []),
    ...(p.limits ? p.limits.map((l) => `only for ${l}`) : p.narrowed && !p.excludeApps.length ? ['only under some conditions'] : []),
  ];
}

/** Which policies apply to which account, and the roles that count for it. */
export function policyReach(d: Datasets) {
  const members = new Map([...policyMembers(d)].map(([k, ids]) => [k, new Set(ids)])), names = new Map([...(read(d, 'groups') ?? []), ...(read(d, 'policyGroups') ?? [])].map((g) => [g.id, g.displayName]));
  const assignments = read(d, 'roleAssignments'), rolesKnown = d.roleAssignments.status === 'ok', held = new Map<string, Map<string, string>>();
  // Conditional Access does not use roles that only cover a part of the tenant.
  for (const r of assignments ?? []) if (r.scope === '/') { const x = held.get(r.principalId) ?? new Map<string, string>(); x.set(r.roleId, r.roleName); held.set(r.principalId, x); }
  /** true, false, or null when it cannot be known. For an exception also the way out. */
  const applies = (p: CaPolicy, u: DirectoryUser): { on: boolean | null; out: string | null } => {
    const mine = held.get(u.id), guest = u.userType === 'Guest', external = !guest && /#EXT#/i.test(u.userPrincipalName), groups = (ids: string[]) => ids.find((g) => members.get(g)?.has(u.id)), dark = (ids: string[]) => ids.some((g) => !members.has(g));
    const side = (kind: 'all' | 'some' | null | undefined): boolean | null => (!kind ? false : guest ? kind === 'all' || null : external ? null : false);
    const inside = coversAllUsers(p) || p.includeUsers.includes(u.id) || !!groups(p.includeGroups) || p.includeRoles.some((r) => mine?.has(r)) || (guest && p.includeUsers.includes('GuestsOrExternalUsers')) || side(p.guests?.include) === true;
    const perhaps = !inside && (dark(p.includeGroups) || (p.includeRoles.length > 0 && !rolesKnown) || side(p.guests?.include) === null || (guest && !p.guests && p.narrowed && !p.includeUsers.length && !p.includeGroups.length && !p.includeRoles.length));
    if (!inside && !perhaps) return { on: false, out: null };
    const group = groups(p.excludeGroups), role = p.excludeRoles?.find((r) => mine?.has(r));
    const out = p.excludeUsers.includes(u.id) ? 'by name' : group ? `through the group ${names.get(group) ?? group}` : role ? `through the role ${mine!.get(role)}` : guest && (p.excludeUsers.includes('GuestsOrExternalUsers') || side(p.guests?.exclude) === true) ? 'as a guest' : null;
    if (out) return { on: false, out: inside ? out : null };
    const unsure = perhaps || dark(p.excludeGroups) || (!!p.excludeRoles?.length && !rolesKnown) || side(p.guests?.exclude) === null;
    return { on: unsure ? null : true, out: null };
  };
  return { applies, held };
}

/** Who really has to pass more than a password, person by person. null when users or policies could not be read. */
export function signInProtection(d: Datasets): SignInProtection | null {
  const users = read(d, 'users'), policies = read(d, 'caPolicies'), defaults = read(d, 'securityDefaults'); if (!users || (!policies && !defaults?.isEnabled)) return null;
  const { applies, held } = policyReach(d);
  const mfa = new Map((read(d, 'mfaRegistration') ?? []).map((m) => [m.id, m.isMfaRegistered]));
  const useful = (policies ?? []).filter((p) => p.state !== 'disabled' && strong(p)).flatMap((p) => { const l = limits(p); return !l || (l.length && p.grantControls.includes('block')) ? [] : [{ p, limits: l }]; });

  let exceptions = false;
  const rows = users.filter((u) => u.accountEnabled && u.externalUserState !== 'PendingAcceptance').map((u): ProtectionRow => {
    const roles = [...(held.get(u.id) ?? [])].filter(([id]) => isPrivileged(id)).map(([, name]) => name).sort(), guest = u.userType === 'Guest';
    const row = (protection: Protection, why: string, hole = why): ProtectionRow => ({ id: u.id, start: `${guest ? 'guest' : 'user'}:${u.id}`, name: u.displayName, email: u.userPrincipalName, type: guest ? 'Guest' : 'Person', protection, why, hole, roles, mfa: mfa.get(u.id) ?? null, last: u.lastSignIn });
    if (defaults?.isEnabled) return row('Protected', 'Security defaults are on');
    const hits = useful.map((x) => ({ ...x, ...applies(x.p, u) })), live = hits.filter((h) => h.p.state === 'enabled'), full = live.filter((h) => !h.limits.length);
    const best = full.find((h) => h.on && h.p.grantControls.includes('block')) ?? full.find((h) => h.on); if (best) return row('Protected', `"${best.p.displayName}" ${how(best.p)}`);
    const unsure = full.find((h) => h.on === null); if (unsure) return row('Not known', `It could not be read whether "${unsure.p.displayName}" covers this account`);
    const left = full.find((h) => h.out), test = hits.find((h) => h.p.state !== 'enabled' && !h.limits.length && h.on), part = live.find((h) => h.limits.length && h.on), maybe = live.find((h) => h.limits.length && h.on === null);
    const emergency = u.kind === 'emergency'; if (left && !emergency) exceptions = true;
    const cause = emergency ? 'Emergency account. Leave it as an exception, with a passkey' : held.get(u.id)?.has(SYNC_ROLE) ? 'Syncs your local Active Directory and cannot do MFA. Leave it as an exception' : left ? `Exception from "${left.p.displayName}" ${left.out}` : test ? `"${test.p.displayName}" would cover it, but only reports` : null;
    if (part) return row('Partly', [cause, `"${part.p.displayName}" ${how(part.p)}, but ${part.limits.join(' and ')}`].filter(Boolean).join('. '), cause ?? undefined);
    if (maybe) return row('Not known', `It could not be read whether "${maybe.p.displayName}" covers this account`);
    if (!defaults) return row('Not known', 'No policy covers it, and security defaults could not be read');
    return row('Not protected', cause ?? 'No policy asks this account for more than a password');
  });
  const seen = (r: ProtectionRow) => (r.last ? new Date(r.last).getTime() : 0);
  rows.sort((a, b) => ORDER.indexOf(a.protection) - ORDER.indexOf(b.protection) || Number(!!b.roles.length) - Number(!!a.roles.length) || Number(a.mfa ?? false) - Number(b.mfa ?? false) || seen(b) - seen(a) || a.name.localeCompare(b.name));
  const holes = new Map<string, { why: string; people: number; admins: number }>();
  for (const r of rows) if (r.protection !== 'Protected') { const h = holes.get(r.hole) ?? { why: r.hole, people: 0, admins: 0 }; h.people++; if (r.roles.length) h.admins++; holes.set(r.hole, h); }
  const count = Object.fromEntries(ORDER.map((p) => [p, rows.filter((r) => r.protection === p).length])) as Record<Protection, number>;
  return { rows, count, holes: [...holes.values()].sort((a, b) => b.people - a.people || b.admins - a.admins || a.why.localeCompare(b.why)), unregistered: rows.filter((r) => r.protection === 'Protected' && r.mfa === false).length, exceptions };
}
