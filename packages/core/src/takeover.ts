import { accessOf } from './access';
import type { LeaverStep } from './access-person';
import { daysSince, isInactive } from './controls/helpers';
import { signInProtection } from './sign-in-protection';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser, RoleAssignment } from './types';

/** tenant: can take control of everything. wide: reaches other people's data or accounts. own: only what the account itself uses. */
export type Reach = 'tenant' | 'wide' | 'own';
export interface TakeoverLine { title: string; detail: string; start: string | null; strong: boolean }
export interface Takeover { reach: Reach; summary: string; can: TakeoverLine[]; weak: { text: string; weight: number }[]; steps: LeaverStep[]; gaps: string[] }

const APP_ADMINS = ['9b895d92-2cd3-44c7-9d02-a6ac2d5ea5c3', '158c047a-c907-4556-b7ef-446551a6b5f7'];
const PASSWORD = 'Set a new password for people without an administrator role, and for some lower roles';
/** From Microsoft's role reference: learn.microsoft.com/entra/identity/role-based-access-control/permissions-reference */
const ROLE_CAN: Record<string, [Reach, string]> = {
  '62e90394-69f5-4237-9190-012177145e10': ['tenant', 'Change every account and setting in the tenant'],
  'e8611ab8-c189-46e8-94e1-60213ab1f814': ['tenant', 'Give itself any role, including Global Administrator'],
  '7be44c8a-adaf-4e2a-84d6-ab2649e08a13': ['tenant', 'Set a new password or sign-in method for anyone, including Global Administrators'],
  [APP_ADMINS[0]!]: ['wide', 'Add a credential to an application and act as it'],
  [APP_ADMINS[1]!]: ['wide', 'Add a credential to an application and act as it'],
  'fe930be7-5e62-47db-91af-98c3a49a38b1': ['wide', `${PASSWORD}, and manage all groups`],
  '729827e3-9c14-49f7-bb1b-9608f156bbb8': ['wide', PASSWORD],
  '966707d0-3269-4727-9be2-8c3a10f19b9d': ['wide', PASSWORD],
  'c4e39bd9-1100-46d3-8c65-fb160da0071f': ['wide', 'Set a new password or sign-in method for people without an administrator role, and for some lower roles'],
  '29232cdf-9323-42fd-ade2-1d097af3e4de': ['wide', 'Manage Exchange Online, including access to every mailbox'],
  'f28a1f50-f6e7-4571-818b-6a12f2af6b6c': ['wide', 'Manage SharePoint and OneDrive, including access to every site'],
  '69091246-20e8-4a56-aa4d-066075b2a7a8': ['wide', 'Manage every team and Microsoft 365 group'],
  'fdd7a751-b60b-444a-984c-02652fe8fa1c': ['wide', 'Manage every group, and so who gets the access it gives'],
  '3a2c62db-5318-420d-8d74-23affee5d9d5': ['wide', 'Manage the devices in Intune, and all security groups'],
  'b1be1c3e-b65d-4f19-8427-f6fa0d97feb9': ['wide', 'Change or turn off the policies that protect sign-in'],
  '194ae4cb-b126-40b2-bd5b-6091b380977d': ['wide', 'Change security settings in Defender and Entra ID'],
  '8ac3fc64-6eca-42ea-9e69-59f4c7b60eb2': ['wide', 'Change how accounts are synced and how people sign in'],
  'f2ef992c-3afb-46b9-b7cf-a126ee74c451': ['wide', 'Read settings and accounts in the whole tenant, but not change them'],
};
/** An application with one of these can hand out roles or permissions, and so take over the tenant. */
const ESCALATES = ['RoleManagement.ReadWrite.Directory', 'AppRoleAssignment.ReadWrite.All'];
const PHONE = new Set(['mobilePhone', 'alternateMobilePhone', 'officePhone', 'sms', 'voice']);
const RANK: Record<Reach, number> = { tenant: 0, wide: 1, own: 2 };
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
const more = (a: Reach, b: Reach) => (RANK[a] < RANK[b] ? a : b);

/** Applications whose own access is worth something to whoever adds a credential to them. */
function usefulApps(d: Datasets) {
  const roles = read(d, 'roleAssignments') ?? [];
  return (read(d, 'servicePrincipals') ?? []).filter((s) => !s.microsoftFirstParty && s.accountEnabled).flatMap((s) => {
    const held = roles.filter((r) => r.principalId === s.id), full = s.applicationPermissions.some((p) => ESCALATES.includes(p)) || held.some((r) => r.scope === '/' && ROLE_CAN[r.roleId]?.[0] === 'tenant');
    return s.applicationPermissions.length || held.length ? [{ s, held, full }] : [];
  }).sort((a, b) => Number(b.full) - Number(a.full) || b.s.applicationPermissions.length - a.s.applicationPermissions.length || a.s.displayName.localeCompare(b.s.displayName));
}
type Useful = ReturnType<typeof usefulApps>;
function reachOf(roles: RoleAssignment[], apps: Useful): Reach {
  return roles.reduce<Reach>((x, r) => (r.scope !== '/' ? x : more(x, APP_ADMINS.includes(r.roleId) && apps.some((a) => a.full) ? 'tenant' : ROLE_CAN[r.roleId]?.[0] ?? 'own')), 'own');
}

/** Known weaknesses only. What could not be read ends up in gaps, never as a good sign. */
function weaknesses(d: Datasets, u: DirectoryUser, reach: Reach, now: Date, inactiveDays: number) {
  const weak: Takeover['weak'] = [], gaps: string[] = [], add = (weight: number, text: string) => weak.push({ weight, text });
  const m = read(d, 'mfaRegistration')?.find((x) => x.id === u.id);
  if (!m) { if (u.accountEnabled) gaps.push('How this account uses MFA is not known.'); }
  else if (!m.isMfaRegistered) add(5, 'Has not registered MFA, so a password can be enough where no policy stops it');
  else {
    if (m.methods.length && m.methods.every((x) => PHONE.has(x))) add(3, 'Has only a phone number as second step, which is easier to trick or take over');
    if (reach !== 'own' && !m.isPasswordlessCapable) add(1, 'Has no passwordless method, although the account reaches a lot');
  }
  const risks = read(d, 'riskyUsers'), risk = risks?.find((r) => r.id === u.id && ['atRisk', 'confirmedCompromised'].includes(r.riskState));
  if (!risks) gaps.push('Risk signals from Microsoft were not read.');
  if (risk) add(6, `Microsoft reports a risk on this account${['low', 'medium', 'high'].includes(risk.riskLevel) ? `, level ${risk.riskLevel}` : ''}`);
  if (u.accountEnabled && isInactive(u, now, inactiveDays)) { const days = daysSince(u.lastSignIn, now); add(3, days === null ? 'Has no recorded sign-in, so nobody may notice if someone uses it' : `Not used for ${plural(days, 'day')}, so nobody may notice if someone uses it`); }
  const policies = read(d, 'caPolicies');
  if (!policies) gaps.push('Conditional Access policies could not be read.');
  const out = policies?.filter((p) => p.state === 'enabled' && p.excludeUsers.includes(u.id)) ?? [];
  if (out.length) add(1, `Named as an exception in ${plural(out.length, 'sign-in policy').replace('policys', 'policies')}: ${out.slice(0, 3).map((p) => p.displayName).join(', ')}${out.length > 3 ? ' and more' : ''}`);
  const sign = u.accountEnabled && !out.length ? signInProtection({ ...d, users: { ...d.users, data: [u] } })?.rows[0] : undefined;
  if (sign?.protection === 'Not protected' || sign?.protection === 'Partly') add(4, sign.hole);
  return { weak: weak.sort((a, b) => b.weight - a.weight), gaps };
}

/** What someone could do with this account, how well it is protected, and what to close first. */
export function takeover(d: Datasets, id: string, now: Date, inactiveDays: number): Takeover | null {
  const view = /^(user|guest):/.test(id) ? accessOf(d, id) : null; if (!view) return null;
  const raw = id.slice(id.indexOf(':') + 1), u = (read(d, 'users') ?? []).find((x) => x.id === raw)!, roles = (read(d, 'roleAssignments') ?? []).filter((r) => r.principalId === raw);
  const apps = usefulApps(d), reach = reachOf(roles, apps), appAdmin = roles.some((r) => APP_ADMINS.includes(r.roleId) && r.scope === '/');
  const can: TakeoverLine[] = [], seen = new Set<string>();
  for (const r of [...roles].sort((a, b) => RANK[ROLE_CAN[a.roleId]?.[0] ?? 'own'] - RANK[ROLE_CAN[b.roleId]?.[0] ?? 'own'])) {
    if (seen.has(r.roleId + r.scope)) continue; seen.add(r.roleId + r.scope);
    const x = ROLE_CAN[r.roleId]; can.push({ title: r.roleName, detail: `${x?.[1] ?? 'See the Microsoft role reference for what this role can do'}${r.scope === '/' ? '' : ', but only in a part of the tenant'}`, start: `role:${r.roleId}`, strong: r.scope === '/' && x?.[0] === 'tenant' });
  }
  const appLine = ({ s, held, full }: Useful[number]) => ({ title: s.displayName, detail: [...held.map((r) => r.roleName), ...s.applicationPermissions].slice(0, 4).join(', ') + (full ? '. Enough to take over the tenant' : ''), start: s.applicationPermissions.length || s.tenantWideScopes.length ? `app:${s.id}` : null, strong: full });
  if (appAdmin) for (const a of apps.slice(0, 10)) { const l = appLine(a); can.push({ ...l, title: `Act as ${l.title}` }); }
  const owns = view.rows.filter((r) => r.access === 'Owner'), member = view.rows.filter((r) => r.access === 'Member'), open = view.rows.filter((r) => r.access === 'Can open');
  if (owns.length) can.push({ title: `Owns ${plural(owns.length, 'team or group').replace('team or groups', 'teams or groups')}`, detail: 'Read and change the content, and let other people in', start: null, strong: false });
  if (member.length) can.push({ title: `Member of ${plural(member.length, 'team or group').replace('team or groups', 'teams or groups')}`, detail: 'Read and change the content', start: null, strong: false });
  if (open.length) can.push({ title: `${plural(open.length, 'public team or group').replace('team or groups', 'teams or groups')}`, detail: 'Open to everyone in the organisation, so also to whoever has this account', start: null, strong: false });
  const copilot = read(d, 'skus')?.find((s) => /copilot/i.test(s.skuPartNumber) && u.assignedSkuIds.includes(s.skuId));
  if (copilot) can.push({ title: 'Copilot', detail: 'Finds sensitive content faster, in everything the account can open', start: null, strong: false });
  can.push({ title: 'Mailbox, chats and OneDrive', detail: 'Read and send as the person, if the account has them', start: null, strong: false });

  const w = weaknesses(d, u, reach, now, inactiveDays), steps: LeaverStep[] = [], step = (title: string, why: string, items: LeaverStep['items'] = [], urgent = false) => steps.push({ title, why, items, urgent });
  const item = (r: { name: string; start: string | null }) => ({ name: r.name, start: r.start });
  step(u.onPremisesSyncEnabled ? 'Turn off the account in your local Active Directory and in Entra ID' : 'Turn off the account', u.onPremisesSyncEnabled ? 'The account is synced. If it is only turned off in the cloud, the next sync can turn it on again.' : 'Turning it off stops new sign-ins.', [], true);
  step('End its sessions', 'A stolen session can keep working after a password change. Revoke the sessions in Entra ID.', [], true);
  if (roles.length) step('Remove its roles until you know more', 'Then nobody can use them, even if the account is turned on by mistake.', view.rows.filter((r) => r.type === 'Role').map(item), true);
  if (reach === 'tenant') step('Look for ways back in', 'Someone with this reach can leave other doors open. Check for new administrators, new accounts, new application credentials and changed sign-in policies.', [], true);
  if (appAdmin && apps.length) step('Check application credentials', 'Remove every secret and certificate that nobody can explain.', apps.map(({ s }) => ({ name: s.displayName, start: appLine({ s, held: [], full: false }).start })));
  step('Give it a new password and check its sign-in methods', 'Remove phones, authenticator apps and passkeys that the person does not recognise.');
  step('Check the mailbox', 'Look for new inbox rules, forwarding and sent mail. They are common after a takeover.');
  step('Check approved applications', 'An application the person approved can keep its access after a password change.');
  if (owns.length) step('Check who was let in', 'The account can add people to these.', owns.map(item));
  const summary = !u.accountEnabled ? 'The account is turned off, so nobody can sign in with it. This is what it would reach if it was turned on.'
    : reach === 'tenant' ? 'Whoever has this account can take control of the whole tenant.' : reach === 'wide' ? 'Whoever has this account reaches much more than the own work of the person.' : read(d, 'roleAssignments') ? 'Whoever has this account reaches what the person can open, and no administrator tools.' : 'Roles could not be read, so the account can reach more than this shows.';
  return { reach, summary, can, weak: w.weak, steps, gaps: [...new Set([...view.gaps, ...w.gaps, ...(appAdmin && !read(d, 'servicePrincipals') ? ['Applications could not be read, so what this account can do through them is missing.'] : [])])] };
}

export interface ProtectFirst { id: string; label: string; reach: Reach; weak: string[]; weight: number }
/** Accounts that reach far and have a known weakness, worst first. null when roles or MFA could not be read. */
export function protectFirst(d: Datasets, now: Date, inactiveDays: number): ProtectFirst[] | null {
  const roles = read(d, 'roleAssignments'), users = read(d, 'users'); if (!roles || !users || !read(d, 'mfaRegistration')) return null;
  const apps = usefulApps(d), by = new Map<string, RoleAssignment[]>(); for (const r of roles) { const l = by.get(r.principalId); if (l) l.push(r); else by.set(r.principalId, [r]); }
  return users.filter((u) => u.accountEnabled && by.has(u.id)).flatMap((u): ProtectFirst[] => {
    const reach = reachOf(by.get(u.id)!, apps); if (reach === 'own') return [];
    const { weak } = weaknesses(d, u, reach, now, inactiveDays), weight = weak.reduce((s, x) => s + x.weight, 0);
    // A lone exception or missing passkey is normal for an emergency account, so it is not listed here.
    return weak.some((x) => x.weight >= 3) ? [{ id: `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`, label: u.displayName, reach, weak: weak.map((x) => x.text), weight }] : [];
  }).sort((a, b) => RANK[a.reach] - RANK[b.reach] || b.weight - a.weight || a.label.localeCompare(b.label));
}
