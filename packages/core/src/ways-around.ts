import { coversAllUsers, daysSince, GLOBAL_ADMIN, n } from './controls/helpers';
import { policyMembers, signInProtection } from './sign-in-protection';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser, M365Group, PolicyGroup, ServicePrincipal } from './types';

// Assessments from before 0.24 have no policyGroups at all.
const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
type Reach = 'all' | 'm365' | 'security';
/** Who can change the policies, and who can change the members of a group that is not role-assignable. From Microsoft's role reference: learn.microsoft.com/entra/identity/role-based-access-control/permissions-reference */
const POLICY_ROLES = new Set([GLOBAL_ADMIN, 'e8611ab8-c189-46e8-94e1-60213ab1f814', 'b1be1c3e-b65d-4f19-8427-f6fa0d97feb9', '194ae4cb-b126-40b2-bd5b-6091b380977d']);
/** These can change role-assignable groups too. */
const TOP_ROLES = new Set([GLOBAL_ADMIN, 'e8611ab8-c189-46e8-94e1-60213ab1f814']);
const GROUP_ROLES: Record<string, Reach> = {
  [GLOBAL_ADMIN]: 'all', 'e8611ab8-c189-46e8-94e1-60213ab1f814': 'all', 'fe930be7-5e62-47db-91af-98c3a49a38b1': 'all', 'fdd7a751-b60b-444a-984c-02652fe8fa1c': 'all', '45d8d3c5-c802-45c6-b32a-1d70b5e1e86e': 'all', '9360feb5-f418-4baa-8175-e2a00bac4301': 'all',
  '69091246-20e8-4a56-aa4d-066075b2a7a8': 'm365', '29232cdf-9323-42fd-ade2-1d097af3e4de': 'm365', 'f28a1f50-f6e7-4571-818b-6a12f2af6b6c': 'm365', '810a2642-a034-447f-a5e8-41beaa378541': 'm365',
  '3a2c62db-5318-420d-8d74-23affee5d9d5': 'security', '11451d60-acb2-45eb-a7d6-43d0f0125c13': 'security', 'b5a8dcf3-09d5-43a9-a639-8e29ef291470': 'security', '744ec460-397e-42ad-a462-8b3f9747a02c': 'security',
};
/** With one of these an app can give itself everything else. */
const TOP_APPS = ['RoleManagement.ReadWrite.Directory', 'AppRoleAssignment.ReadWrite.All'];
const POLICY_APPS = [...TOP_APPS, 'Policy.ReadWrite.ConditionalAccess'], GROUP_APPS = [...TOP_APPS, 'GroupMember.ReadWrite.All', 'Group.ReadWrite.All', 'Directory.ReadWrite.All'];

export type WayLevel = 'High' | 'Medium' | 'Not known' | 'Low';
const ORDER: WayLevel[] = ['High', 'Medium', 'Not known', 'Low'];
export interface WayGroup {
  id: string; /** For the access view. null when the group is not there. */ start: string | null; name: string; type: 'Team' | 'Microsoft 365 group' | 'Security group' | 'Group'; level: WayLevel; why: string; fix: string;
  /** Policies that it lets people out of, or that only cover people through it. */ out: string[]; only: string[]; /** Every policy it is used in only reports. */ trial: boolean;
  /** null when they could not be read. */ members: number | null; admins: number | null; owners: { id: string; start: string; name: string; guest: boolean }[] | null; /** Role-assignable, so few can change it. */ locked: boolean;
}
export interface Changer {
  id: string; start: string; name: string; type: 'Person' | 'Guest' | 'App'; /** The roles or permissions that allow it. */ how: string[];
  can: 'Policies and groups' | 'Policies' | 'Groups'; /** Why this one is worth a look first. */ weak: string | null;
}
export interface WaysAround { groups: WayGroup[]; changers: Changer[]; gaps: string[] }

/** How someone could get out of the sign-in policies without breaking in: groups that are exceptions, and who can change the rules. null when the policies could not be read. */
export function waysAround(d: Datasets, now: Date, inactiveDays: number): WaysAround | null {
  const all = read(d, 'caPolicies'); if (!all) return null;
  const policies = all.filter((p) => p.state !== 'disabled'), users = read(d, 'users'), byId = new Map((users ?? []).map((u) => [u.id, u])), roles = read(d, 'roleAssignments'), apps = read(d, 'servicePrincipals'), members = policyMembers(d), gaps: string[] = [];
  const m365 = new Map((read(d, 'groups') ?? []).map((g) => [g.id, g])), named = new Map((read(d, 'policyGroups') ?? []).map((g) => [g.id, g]));
  const works = (u: DirectoryUser | undefined): u is DirectoryUser => !!u && u.accountEnabled, start = (u: DirectoryUser) => `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`;
  const hold = new Map<string, Map<string, string>>(); let parts = 0, dark = 0;
  for (const r of roles ?? []) {
    if (!POLICY_ROLES.has(r.roleId) && !GROUP_ROLES[r.roleId]) continue; if (r.scope !== '/') { parts++; continue; }
    const ids = r.principalType === 'group' ? members.get(r.principalId) : [r.principalId]; if (!ids) { dark++; continue; }
    for (const id of ids) { const x = hold.get(id) ?? new Map<string, string>(); x.set(r.roleId, r.roleName); hold.set(id, x); }
  }

  const used = [...new Set(policies.flatMap((p) => [...p.excludeGroups, ...(coversAllUsers(p) ? [] : p.includeGroups)]))];
  const groups = used.flatMap((id): WayGroup[] => {
    const g: M365Group | undefined = m365.get(id), p: PolicyGroup | undefined = named.get(id); if (p?.displayName === 'Deleted group') return [];
    const uses = policies.filter((x) => x.excludeGroups.includes(id) || (!coversAllUsers(x) && x.includeGroups.includes(id))), out = uses.filter((x) => x.excludeGroups.includes(id)), only = uses.filter((x) => !out.includes(x)), trial = uses.every((x) => x.state !== 'enabled');
    const unified = !!g || p?.kind === 'm365', type = g ? (g.isTeam ? 'Team' : 'Microsoft 365 group') : p?.kind === 'm365' ? 'Microsoft 365 group' : p?.kind === 'security' ? 'Security group' : 'Group';
    const ids = members.get(id) ?? null, ownerIds = p?.ownerIds ?? g?.ownerIds ?? null, own = ownerIds && users ? ownerIds.map((o) => byId.get(o)).filter(works) : null, unread = !!ownerIds && d.users.status !== 'ok' && ownerIds.some((o) => !byId.has(o));
    const open = unified && !p?.dynamic && (p?.visibility ?? g?.visibility) === 'Public', plain = own?.filter((u) => ![...(hold.get(u.id)?.keys() ?? [])].some((r) => POLICY_ROLES.has(r))) ?? [], guest = plain.find((u) => u.userType === 'Guest');
    const byApp = d.users.status === 'ok' && !!ownerIds?.some((o) => !byId.has(o));
    const seen = !!g || p?.kind !== undefined, lets = out.length > 0, does = lets ? 'let people out of the policy' : 'take people out of the policy';
    const [level, why, fix]: [WayLevel, string, string] = open && lets ? ['High', 'It is public, so anyone here can join it, and the policy stops applying to them', 'Make the group private, then go through the members']
      : p?.dynamic ? ['Medium', 'A rule decides who is in it, so whoever can change the details of an account can change that too', 'Read the rule for the group, and check who can edit the fields it uses']
      : p?.synced ? ['Not known', 'It comes from your local Active Directory, so whoever can change it there decides', 'Check in Active Directory who can change the members']
      : guest ? ['High', `${guest.displayName} is a guest and owns it, so someone outside can ${does}`, 'Remove the guest as owner']
      : plain.length ? ['Medium', `${plain.length === 1 ? `${plain[0]!.displayName} owns it and can` : `${plain.length} owners can`} ${does}, without a role that may change policies`, 'Let only administrators own it, or use a role-assignable group']
      : byApp ? ['Medium', `An app owns it, so whoever controls the app can ${does}`, 'Remove the app as owner, or check who can sign in as it']
      : !seen || !own || unread ? ['Not known', seen ? 'The owners could not be read' : 'The kind of group and its owners could not be read', 'Look at the group in the Entra admin center']
      : !lets && unified ? ['Medium', 'The policy only covers the members, and a member of a Microsoft 365 group can leave it', 'Let the policy cover everyone, or use a security group']
      : ['Low', p?.locked ? 'Only the highest administrators can change it' : 'Only administrators can change the members', 'Go through the members now and then'];
    return [{
      id, start: g ? `group:${id}` : null, name: p?.displayName ?? g?.displayName ?? 'Group without a readable name', type, level: trial && level === 'High' ? 'Medium' : level, why, fix, out: out.map((x) => x.displayName), only: only.map((x) => x.displayName), trial,
      members: ids && ids.length, admins: ids && roles ? ids.filter((m) => hold.has(m)).length : null, owners: own && !unread ? own.map((u) => ({ id: u.id, start: start(u), name: u.displayName, guest: u.userType === 'Guest' })) : null, locked: !!p?.locked,
    }];
  }).sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level) || Number(b.out.length > 0) - Number(a.out.length > 0) || (b.members ?? 0) - (a.members ?? 0) || a.name.localeCompare(b.name));

  // Only the kinds of groups that a policy really uses give anyone a way around it.
  const kinds = groups.filter((g) => !named.get(g.id)?.dynamic && !named.get(g.id)?.synced), touches = (r: Reach) => kinds.some((g) => !g.locked && (r === 'all' || (r === 'security' ? !['Team', 'Microsoft 365 group'].includes(g.type) : g.type !== 'Security group')));
  const can = (policy: boolean, group: boolean): Changer['can'] | null => (policy && group ? 'Policies and groups' : policy ? 'Policies' : group ? 'Groups' : null);
  const byRole = (id: string) => { const mine = [...(hold.get(id) ?? [])], policy = mine.filter(([r]) => POLICY_ROLES.has(r)), group = mine.filter(([r]) => GROUP_ROLES[r] && (touches(GROUP_ROLES[r]!) || (TOP_ROLES.has(r) && kinds.length > 0))); return { policy, group, names: [...new Set([...policy, ...group].map(([, name]) => name))] }; };
  const protection = new Map((signInProtection(d)?.rows ?? []).map((r) => [r.id, r])), changers: Changer[] = [];
  for (const id of hold.keys()) {
    const u = byId.get(id); if (!works(u)) continue; const r = byRole(id), what = can(r.policy.length > 0, r.group.length > 0); if (!what) continue;
    const p = protection.get(id), idle = u.lastSignIn === undefined ? null : daysSince(u.lastSignIn, now), pending = u.externalUserState === 'PendingAcceptance';
    changers.push({ id, start: start(u), name: u.displayName, type: u.userType === 'Guest' ? 'Guest' : 'Person', how: r.names, can: what, weak: u.kind === 'emergency' ? null : pending ? 'Invited but never accepted, so the role waits for whoever opens the invitation' : p?.protection === 'Not protected' ? 'Can sign in with only a password' : u.userType === 'Guest' ? 'A guest, so another organisation decides how the account is looked after' : idle !== null && idle > inactiveDays ? `Not used for ${n(idle, 'day')}` : null });
  }
  const signIns = d.appSignIns?.status === 'ok' ? new Map(d.appSignIns.data!.map((s) => [s.appId, s.last])) : null;
  for (const s of (apps ?? []).filter((x: ServicePrincipal) => !x.microsoftFirstParty && x.accountEnabled)) {
    const r = byRole(s.id), has = (list: string[]) => s.applicationPermissions.filter((p) => list.includes(p)), policy = has(POLICY_APPS), group = has(GROUP_APPS).filter((p) => (TOP_APPS.includes(p) ? kinds.length > 0 : touches('all')));
    const what = can(policy.length + r.policy.length > 0, group.length + r.group.length > 0); if (!what) continue;
    const idle = signIns ? daysSince(signIns.get(s.appId) ?? null, now) : 0;
    changers.push({ id: s.id, start: `app:${s.id}`, name: s.displayName, type: 'App', how: [...r.names, ...new Set([...policy, ...group])], can: what, weak: idle === null ? 'No sign-in is recorded, so perhaps nobody needs it' : idle > inactiveDays ? `Not used for ${n(idle, 'day')}` : null });
  }
  const rank: Changer['can'][] = ['Policies and groups', 'Policies', 'Groups'];
  changers.sort((a, b) => Number(!!b.weak) - Number(!!a.weak) || rank.indexOf(a.can) - rank.indexOf(b.can) || a.name.localeCompare(b.name));

  const nameless = used.filter((id) => !named.has(id) && !m365.has(id)).length;
  if (nameless) gaps.push(`${n(nameless, 'group')} in the policies could not be read.`);
  if (!users) gaps.push('Users could not be read, so no people are shown.'); if (!roles) gaps.push('Admin roles could not be read, so the list of who can change the rules is not complete.'); else if (d.roleAssignments.status !== 'ok') gaps.push('Not all admin roles could be read.');
  if (!apps) gaps.push('Apps could not be read.'); if (dark) gaps.push(`${n(dark, 'role')} ${dark === 1 ? 'is' : 'are'} given to a group whose members could not be read.`); if (parts) gaps.push(`${n(parts, 'role')} that only ${parts === 1 ? 'covers' : 'cover'} a part of the tenant ${parts === 1 ? 'is' : 'are'} not counted.`);
  return { groups, changers, gaps };
}
