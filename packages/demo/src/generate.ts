import type { Application, AppSignIn, CaPolicy, DatasetKey, Datasets, DirectoryChange, DirectoryUser, GroupActivity, M365Group, MailDomain, PolicyGroup, MfaRegistration, RoleAssignment, ServicePrincipal, SiteSharing, SiteUsage } from '@lantern/core';
import { DATASET_KEYS } from '@lantern/core';
import { HISTORY_STEPS, type DemoProfile } from './profiles';
import { rng } from './random';

const DAY = 86_400_000;
const FIRST = ['Amara', 'Joel', 'Priya', 'Tomas', 'Ingrid', 'Malik', 'Sofia', 'Declan', 'Yuki', 'Hanna', 'Omar', 'Clara', 'Mateo', 'Freya', 'Kwame', 'Elena', 'Rasmus', 'Nadia', 'Oscar', 'Leila', 'Viktor', 'Grace', 'Samir', 'Maja', 'Dmitri', 'Aisha', 'Lukas', 'Noor', 'Henrik', 'Bianca'];
const LAST = ['Okafor', 'Lindqvist', 'Raman', 'Novak', 'Berg', 'Haddad', 'Marino', 'Byrne', 'Tanaka', 'Keller', 'Farouk', 'Duval', 'Reyes', 'Holm', 'Mensah', 'Petrova', 'Dahl', 'Karim', 'Wilde', 'Nasser', 'Ivanov', 'Osei', 'Patel', 'Nilsen', 'Volkov', 'Rahman', 'Weiss', 'Aziz', 'Strand', 'Costa'];
const PARTNERS = ['harbourline.example', 'quillconsult.example', 'mossandpike.example', 'tidalfreight.example', 'oakenlaw.example'];
const ROLE = { ga: ['62e90394-69f5-4237-9190-012177145e10', 'Global Administrator'], ex: ['29232cdf-9323-42fd-ade2-1d097af3e4de', 'Exchange Administrator'], sp: ['f28a1f50-f6e7-4571-818b-6a12f2af6b6c', 'SharePoint Administrator'], ua: ['fe930be7-5e62-47db-91af-98c3a49a38b1', 'User Administrator'], app: ['9b895d92-2cd3-44c7-9d02-a6ac2d5ea5c3', 'Application Administrator'], sec: ['194ae4cb-b126-40b2-bd5b-6091b380977d', 'Security Administrator'], gr: ['f2ef992c-3afb-46b9-b7cf-a126ee74c451', 'Global Reader'] } as const;

/**
 * Builds the raw evidence for a fictional tenant. The output has the same shape as the live
 * collectors, and the normal engine evaluates it, so demo results are computed and never scripted.
 *
 * step   history step, 1 (oldest) to HISTORY_STEPS (current)
 * fixes  controls the visitor has marked as fixed in the simulated tenant
 */
export function generateDatasets(p: DemoProfile, now: Date, step = HISTORY_STEPS, fixes: string[] = []): Datasets {
  const r = rng(p.seed), past = step < HISTORY_STEPS;
  const at = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  const has = (id: string) => p.problems.includes(id) && !fixes.includes(id) && !(p.fixed[id] !== undefined && p.fixed[id]! <= step);

  const skus = p.skus.map((s) => ({ skuId: r.uuid(), skuPartNumber: s.part, enabled: s.enabled, consumed: 0, servicePlans: s.plans }));

  /* People. Every random draw happens regardless of `has`, so a fix never reshuffles the tenant. */
  const taken = new Set<string>();
  const person = (domain: string) => {
    let name = '', key = '';
    do { const f = r.pick(FIRST), l = r.pick(LAST); name = `${f} ${l}`; key = `${f}.${l}@${domain}`.toLowerCase(); } while (taken.has(key));
    taken.add(key);
    return { name, upn: key };
  };
  const users: DirectoryUser[] = [], mfa: MfaRegistration[] = [];
  for (let i = 0; i < p.members; i++) {
    const { name, upn } = person(p.domain), id = r.uuid();
    const idle = r.chance(0.07) && i > 12, disabled = r.chance(0.04) && i > 12, seen = r.int(0, 20), idleFor = r.int(100, 400), noMfa = r.chance(0.1), phone = r.chance(0.15), less = r.chance(0.2), age = r.int(120, 1900), synced = r.chance(0.6);
    const lic = p.skus.map((s) => r.next() < s.share);
    const enabled = !(disabled || (idle && !has('ID-002')));
    const assigned = skus.filter((s, k) => {
      if (!lic[k]) return false;
      if (!enabled && !has('LI-002')) return false;
      if (idle && !has('LI-002')) return false;
      return true;
    }).map((s) => s.skuId);
    users.push({ id, displayName: name, userPrincipalName: upn, userType: 'Member', accountEnabled: enabled, createdDateTime: at(age), onPremisesSyncEnabled: synced, externalUserState: null, assignedSkuIds: assigned, lastSignIn: at(idle ? idleFor : seen) });
    if (!enabled) continue;
    const registered = !(noMfa && i > 12 && has('ID-001'));
    const strong = less || !has('ID-005') || !phone;
    mfa.push({ id, userPrincipalName: upn, isAdmin: false, isMfaRegistered: registered, isMfaCapable: registered, isPasswordlessCapable: registered && less, methods: registered ? (strong ? ['microsoftAuthenticatorPush', 'mobilePhone', ...(less ? ['passKeyDeviceBound'] : [])] : ['mobilePhone']) : [] });
  }
  for (let i = 0; i < p.guests; i++) {
    const { name, upn } = person(r.pick(PARTNERS)), id = r.uuid();
    const pending = r.chance(0.12) && i > 3, idle = r.chance(0.3) && i > 3, seen = r.int(1, 50), idleFor = r.int(110, 500), age = r.int(100, 900);
    if (pending && !has('ID-008')) continue;
    if (idle && !pending && !has('ID-003')) continue;
    users.push({ id, displayName: name, userPrincipalName: `${upn.replace('@', '_')}#EXT#@${p.domain}`, userType: 'Guest', accountEnabled: true, createdDateTime: at(age), onPremisesSyncEnabled: false, externalUserState: pending ? 'PendingAcceptance' : 'Accepted', assignedSkuIds: [], lastSignIn: pending ? null : at(idle ? idleFor : seen) });
  }
  const members = users.filter((u) => u.userType === 'Member'), guests = users.filter((u) => u.userType === 'Guest');
  const reg = (id: string) => mfa.find((m) => m.id === id)!;

  /* Overlap and Copilot waste follow their own controls */
  const e3 = skus.find((s) => s.skuPartNumber === 'SPE_E3'), e5 = skus.find((s) => s.skuPartNumber === 'SPE_E5');
  if (!has('LI-003')) for (const u of users) {
    const ems = skus.find((s) => s.skuPartNumber === 'EMS');
    if (e5 && u.assignedSkuIds.includes(e5.skuId)) u.assignedSkuIds = u.assignedSkuIds.filter((s) => s !== e3?.skuId);
    if (ems && e3 && u.assignedSkuIds.includes(e3.skuId)) u.assignedSkuIds = u.assignedSkuIds.filter((s) => s !== ems.skuId);
  }
  for (const s of skus) {
    s.consumed = users.filter((u) => u.assignedSkuIds.includes(s.skuId)).length;
    s.enabled = Math.max(s.enabled, s.consumed);
    if (!has('LI-001') || (/copilot/i.test(s.skuPartNumber) && !has('LI-004'))) s.enabled = s.consumed;
  }

  /* Administrators: the first members in the list */
  const roles: RoleAssignment[] = [];
  const give = (u: { id: string; displayName: string }, x: readonly [string, string], type: RoleAssignment['principalType'] = 'user') =>
    roles.push({ id: `${u.id.slice(0, 8)}-${x[0].slice(0, 8)}`, principalId: u.id, principalName: u.displayName, principalType: type, roleId: x[0], roleName: x[1], scope: '/' });
  const m = (i: number) => members[i]!;
  if (p.sharedAdmin) { Object.assign(m(10), { displayName: 'IT Admin', userPrincipalName: `it.admin@${p.domain}` }); reg(m(10).id).userPrincipalName = m(10).userPrincipalName; }
  if (p.adminAccount) { Object.assign(m(6), { displayName: `Admin ${m(20).displayName}`, userPrincipalName: `adm.${m(20).userPrincipalName}`, assignedSkuIds: [] }); reg(m(6).id).userPrincipalName = m(6).userPrincipalName; }
  [0, 1, 2].forEach((i) => give(m(i), ROLE.ga));
  if (has('PA-001')) [3, 4, 5, 6].forEach((i) => give(m(i), ROLE.ga));
  give(m(7), ROLE.ex); give(m(8), ROLE.sp); give(m(9), ROLE.ua); give(m(10), ROLE.app); if (!past) give(m(11), ROLE.gr); give(m(1), ROLE.sec);
  for (const id of new Set(roles.map((x) => x.principalId))) {
    const u = users.find((x) => x.id === id)!, k = members.indexOf(u), row = reg(id);
    u.accountEnabled = true;
    u.onPremisesSyncEnabled = has('PA-004') && [2, 5, 8].includes(k);
    const dormant = has('PA-007') && (k === 5 || k === 9);
    u.lastSignIn = dormant ? at(190 + k) : at(k % 4);
    const none = has('PA-002') && (k === 5 || k === 8);
    const strong = !has('PA-003') || k < 2;
    Object.assign(row, { isAdmin: true, isMfaRegistered: !none, isMfaCapable: !none, isPasswordlessCapable: !none && strong, methods: none ? [] : strong ? ['fido2SecurityKey', 'microsoftAuthenticatorPush'] : ['microsoftAuthenticatorPush'] });
  }
  if (has('PA-006') && guests[0]) give(guests[0], ROLE.ex);
  // Someone who left, and an invitation nobody opened. Both still have the role.
  const left = has('PA-007') ? members.find((u, i) => i > 14 && !u.accountEnabled) : undefined, invited = has('PA-006') ? guests.find((u) => u.externalUserState === 'PendingAcceptance') : undefined;
  if (left) give(left, ROLE.sp); if (invited) give(invited, ROLE.ua);

  /* Conditional Access */
  const base: Omit<CaPolicy, 'id' | 'displayName' | 'grantControls'> = { state: 'enabled', includeUsers: ['All'], excludeUsers: [m(0).id], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantOperator: 'OR', authenticationStrength: null, narrowed: false, limits: [], excludeRoles: [], guests: { include: null, exclude: null }, session: [], changed: at(200 - (HISTORY_STEPS - step) * 30) };
  const ca = (displayName: string, grantControls: string[], x: Partial<CaPolicy> = {}): CaPolicy => ({ ...base, id: r.uuid(), displayName, grantControls, ...x });
  const all = [
    ca('Require MFA for all users', ['mfa'], { excludeGroups: has('CA-006') ? ['c0ffee00-0000-4000-a000-000000000001'] : [], state: has('CA-001') ? 'disabled' : 'enabled' }),
    ca('Block legacy authentication', ['block'], { clientAppTypes: ['exchangeActiveSync', 'other'], state: has('CA-002') ? 'disabled' : 'enabled' }),
    ca('Require strong MFA for administrators', [], { includeUsers: [], includeRoles: [ROLE.ga[0], ROLE.ex[0], ROLE.sp[0]], authenticationStrength: 'Phishing-resistant MFA', state: has('CA-003') ? 'disabled' : 'enabled' }),
    ca('Require compliant device for Office', past ? ['compliantDevice'] : ['compliantDevice', 'domainJoinedDevice'], { includeApps: ['Office365'], ...(past ? {} : { changed: at(6) }), state: has('CA-004') ? 'enabledForReportingButNotEnforced' : 'enabled' }),
    ca('Block device code flow', ['block'], { transferMethods: ['deviceCodeFlow'], state: has('CA-005') ? 'disabled' : 'enabled' }),
    ca('Require MFA for risky sign-ins', ['mfa'], { signInRiskLevels: ['high', 'medium'], state: has('CA-007') ? 'disabled' : 'enabled' }),
  ];

  // People who were let out of MFA for a while, and never put back.
  const policyGroups: PolicyGroup[] = has('CA-006') ? [{ id: 'c0ffee00-0000-4000-a000-000000000001', displayName: 'MFA exceptions', memberIds: [m(9), ...members.slice(14).filter((u, i) => u.accountEnabled && i % 9 === 2), ...guests.slice(0, 2)].slice(0, past ? 8 : 9).map((u) => u.id), kind: 'security', visibility: null, ownerIds: [m(9).id], dynamic: false, synced: false, locked: false }] : [];

  /* Applications */
  const names = ['Invoice Sync', 'HR Data Bridge', 'Backup Connector', 'Ticket Integration', 'Reporting Export', 'Door Access Sync', 'Mail Archive', 'Site Provisioning'];
  const applications: Application[] = [], servicePrincipals: ServicePrincipal[] = [];
  names.forEach((displayName, i) => {
    const appId = r.uuid(), id = r.uuid(), spId = r.uuid(), started = r.int(60, 300);
    const long = has('APP-005') && (i === 2 || i === 6), soon = has('APP-003') && (i === 0 || i === 3);
    applications.push({ id, appId, displayName, createdDateTime: at(started + 200), ...((none) => ({ ownerCount: none ? 0 : 2, ownerIds: none ? [] : [m(14 + i).id, m(24 + i).id] }))(has('APP-006') && [2, 4, 6].includes(i)), credentials: [{ keyId: r.uuid(), type: i % 3 === 1 ? 'certificate' : 'secret', startDateTime: at(long ? 200 : soon ? 345 : started), endDateTime: at(long ? -900 : soon ? -(9 + i * 4) : started - 364 < -31 ? started - 364 : -120) }] });
    // Left from renewals. The IDs come from the app, so that no random number moves.
    const old = (k: string, type: 'secret' | 'certificate', from: number, to: number) => applications.at(-1)!.credentials.push({ keyId: `${id.slice(0, -1)}${k}`, type, startDateTime: at(from), endDateTime: at(to) });
    if (i === 1) old('a', 'certificate', 350, -12); if (i === 4) { old('a', 'secret', 500, 140); old('b', 'secret', 900, 535); }
    const broad = has('APP-004') && !(past && i === 7) ? ({ 1: ['User.ReadWrite.All'], 2: ['Sites.Read.All', 'Mail.Read'], 6: ['Mail.ReadWrite'], 7: ['Sites.FullControl.All'] } as Record<number, string[]>)[i] ?? [] : [];
    servicePrincipals.push({ id: spId, appId, displayName, publisher: p.name, verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: true, applicationPermissions: ['User.Read.All', ...broad], tenantWideScopes: ['User.Read'] });
  });
  for (const [displayName, scope] of [['Quill Meeting Notes', 'Mail.Read'], ['SwiftSign', 'Files.ReadWrite.All'], ['Tidal Freight Planner', 'Calendars.Read']] as const)
    servicePrincipals.push({ id: r.uuid(), appId: r.uuid(), displayName, publisher: `${displayName} Ltd`, verifiedPublisher: displayName === 'SwiftSign', microsoftFirstParty: false, accountEnabled: true, applicationPermissions: [], tenantWideScopes: ['User.Read', ...(scope.startsWith('Cal') || has('APP-007') ? [scope] : [])] });
  // A program that someone approved to copy files. It is the ID that rclone publishes. The object ID comes from another app, so that no random number moves.
  if (has('APP-007')) servicePrincipals.push({ id: `${servicePrincipals[0]!.id.slice(0, -1)}e`, appId: 'b15665d9-eda6-4092-8539-0eec376afd59', displayName: 'rclone', publisher: null, verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: true, applicationPermissions: [], tenantWideScopes: ['User.Read'] });
  // Days since the last sign-in by the app itself and for a user. No random numbers, so nothing else moves.
  const seen: [number | null, number | null][] = [[0, null], [1, null], [410, null], [2, 4], [0, null], [1, null], [null, null], [null, 3], [null, 5], [null, 260], [null, 1], [null, 6]];
  const appSignIns: AppSignIn[] = servicePrincipals.flatMap((s, i) => {
    const [a = null, u = null] = seen[i] ?? []; if (a === null && u === null) return [];
    return [{ appId: s.appId, asApp: a === null ? null : at(a), forUser: u === null ? null : at(u), last: at(Math.min(a ?? Infinity, u ?? Infinity)) }];
  });
  if (has('PA-005')) give({ id: servicePrincipals[7]!.id, displayName: servicePrincipals[7]!.displayName }, ROLE.app, 'servicePrincipal');

  /* Collaboration */
  const groups: M365Group[] = [], siteUsage: SiteUsage[] = [], siteSharing: SiteSharing[] = [], groupActivity: GroupActivity[] = [];
  const base_url = `https://${p.domain.split('.')[0]}.sharepoint.example/sites/`;
  // One random sequence per group, so that membership never reshuffles anything else.
  const some = (from: DirectoryUser[], n: number, seed: number) => { const pick = rng(seed); const pool = [...from], out: string[] = []; while (out.length < n && pool.length) out.push(pool.splice(pick.int(0, pool.length - 1), 1)[0]!.id); return out; };
  p.groups.forEach((displayName, i) => {
    const id = r.uuid(), siteId = r.uuid(), nGuests = r.chance(0.5) ? r.int(1, 5) : 0, start = r.int(0, Math.max(0, guests.length - 6));
    const files = r.int(120, 9400), idle = r.chance(0.2), last = r.int(0, 25), idleFor = r.int(190, 700), anon = r.chance(0.3) ? r.int(1, 14) : 0, org = r.chance(0.45) ? r.int(2, 40) : 0, label = r.chance(0.35), count = r.int(5, 60);
    const pub = has('SP-007') && (i % 5 === 2 || i % 7 === 3), orphan = has('SP-008') && i % 6 === 2;
    const guestIds = guests.slice(start, start + nGuests).filter((g) => g.externalUserState === 'Accepted').map((g) => g.id);
    const labelled = !has('DG-001') || label || (guestIds.length > 0 && !has('DG-002'));
    const url = base_url + displayName.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const inside = some(members, Math.max(2, count - guestIds.length), p.seed * 31 + i), ownerIds = orphan ? [] : inside.slice(0, 2);
    // The current step has a few joiners and leavers, so that there is something to compare with.
    const outside = members.find((u, k) => k > 20 + i && u.accountEnabled && !inside.includes(u.id));
    const memberIds = [...(past && i % 4 === 1 ? inside.slice(0, Math.max(2, inside.length - 2)) : inside), ...(past && i % 5 === 3 && outside ? [outside.id] : []), ...guestIds];
    groups.push({ id, displayName, visibility: pub ? 'Public' : 'Private', ownerCount: ownerIds.length, memberCount: memberIds.length, memberIds, ownerIds, guestIds, sensitivityLabel: labelled ? (i % 3 ? 'Internal' : 'Confidential') : null, isTeam: r.chance(0.7) });
    siteUsage.push({ id: siteId, name: displayName, url, owner: has('SP-006') && (orphan || i % 9 === 4) ? null : `${displayName} Owners`, lastActivity: at(idle && has('SP-005') ? idleFor : last), fileCount: files, storageBytes: files * r.int(200_000, 900_000), template: 'Group' });
    // Every fifth team talks in the channels without touching a file.
    const used = siteUsage.at(-1)!; Object.assign(groups.at(-1)!, { created: at(1000 + i) }); groupActivity.push({ id, group: used.lastActivity, ...(groups.at(-1)!.isTeam ? { team: i % 5 === 0 ? at(3) : used.lastActivity } : {}), files, storageBytes: used.storageBytes });
    siteSharing.push({ siteId, siteName: displayName, siteUrl: url, groupId: id, anonymousItems: has('SP-009') ? anon : 0, organisationItems: has('SP-010') ? org : 0, itemsScanned: Math.min(files, 200) });
  });

  // A team with an old scanner was let out of a policy. The team is public.
  const letOut = has('CA-006') ? groups.find((g) => g.visibility === 'Public' && g.isTeam) : undefined;
  if (letOut) { all[1]!.excludeGroups = [letOut.id]; policyGroups.push({ id: letOut.id, displayName: letOut.displayName, memberIds: letOut.memberIds!, kind: 'm365', visibility: 'Public', ownerIds: letOut.ownerIds!, dynamic: false, synced: false, locked: false }); }

  // A guest from a domain that is one character away from the real one.
  const odd = has('SP-003') && has('ID-008') ? guests.findLast((g) => g.externalUserState === 'Accepted' && groups.some((x) => x.guestIds.includes(g.id)) && !roles.some((x) => x.principalId === g.id)) : undefined;
  if (odd) odd.userPrincipalName = odd.userPrincipalName.replace(/_[^_@#]+#EXT#/, `_${p.domain.replace(/l/, '1')}#EXT#`);

  /* Signals */
  const cop = skus.find((s) => /copilot/i.test(s.skuPartNumber));
  const plain = members.slice(13).filter((u) => u.accountEnabled);
  const riskyPick = [plain.find((u) => cop && u.assignedSkuIds.includes(cop.skuId)) ?? plain[3]!, plain[9]!];
  const riskyUsers = riskyPick.map((u, i) => ({ id: u.id, userPrincipalName: u.userPrincipalName, riskLevel: i ? 'medium' as const : 'high' as const, riskState: has('ID-004') ? 'atRisk' : 'remediated', riskLastUpdated: at(2 + i) }));
  const max = 280, pts = Math.round(max * (0.4 + step * 0.035 + fixes.length * 0.008));
  const open = has('MO-002');

  // One domain for mail, and one that was bought to protect the name.
  const spare = p.domain.replace('.example', '-group.example'), // A newsletter service was let in since the step before.
    spf = `v=spf1 include:spf.protection.outlook.com${past ? '' : ' include:_spf.newsletter.example'}`;
  const mailDomains: MailDomain[] = [
    { domain: p.domain, mx: [`${p.domain.replace('.', '-')}.mail.protection.outlook.com`], spf: [has('EM-001') ? `${spf} ?all` : `${spf} -all`], spfLookups: past ? 2 : 3, dmarc: has('EM-003') ? { record: `v=DMARC1; p=none; rua=mailto:dmarc@${p.domain}`, on: p.domain } : { record: 'v=DMARC1; p=reject', on: p.domain }, dkim: has('EM-002') ? [] : ['selector1', 'selector2'] },
    { domain: spare, mx: [], spf: has('EM-001') ? [] : ['v=spf1 -all'], spfLookups: 0, dmarc: has('EM-003') ? null : { record: 'v=DMARC1; p=reject', on: spare }, dkim: [] },
  ];

  // Who did what since the step before. No random numbers. Not everything is in the log, just like in a real tenant.
  const event = (days: number, activity: string, by: DirectoryUser | string, ...targets: string[]): DirectoryChange => ({ at: at(days), activity, ...(typeof by === 'string' ? { by, byId: null, app: true } : { by: by.userPrincipalName, byId: by.id, app: false }), targets });
  const directoryChanges: DirectoryChange[] = past ? [] : [
    event(4, 'Add member to role', m(0), m(11).id, ROLE.gr[0]), event(6, 'Update conditional access policy', m(1), all[3]!.id), event(9, 'Update authorization policy', m(2)), event(12, 'Add app role assignment to service principal', m(10), servicePrincipals[7]!.id),
    ...policyGroups.flatMap((g) => (g.memberIds?.length ? [event(3, 'Add member to group', m(9), g.memberIds.at(-1)!, g.id)] : [])),
    ...groups.flatMap((g, i) => { const owner = users.find((u) => u.id === g.ownerIds?.[0]), own = g.memberIds!.filter((x) => !g.guestIds.includes(x)); return owner && i % 4 === 1 ? own.slice(-2).map((x, k) => event(5 + i, 'Add member to group', k ? 'Microsoft Teams Services' : owner, x, g.id)) : []; }),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const data: { [K in DatasetKey]: Datasets[K]['data'] } = {
    organisation: { id: p.id, displayName: p.name, domains: [p.domain, spare] }, mailDomains,
    users, mfaRegistration: mfa, roleAssignments: roles, caPolicies: all, policyGroups, securityDefaults: { isEnabled: false },
    authorizationPolicy: {
      allowInvitesFrom: has('ID-006') ? (past ? 'adminsGuestInvitersAndAllMembers' : 'everyone') : 'adminsAndGuestInviters',
      guestUserRoleId: has('ID-007') ? '10dae51f-b6af-4016-8d66-8c2a99b929b3' : '2af84b1e-32c8-42b7-82bc-daa82404023b',
      allowedToCreateApps: has('APP-002'),
      permissionGrantPolicies: [has('APP-001') ? 'ManagePermissionGrantsForSelf.microsoft-user-default-legacy' : 'ManagePermissionGrantsForSelf.microsoft-user-default-low'],
    },
    applications, servicePrincipals, appSignIns, riskyUsers, skus, directoryChanges,
    sharepointSettings: { sharingCapability: has('SP-001') ? 'externalUserAndGuestSharing' : 'externalUserSharingOnly', isResharingByExternalUsersEnabled: has('SP-002'), sharingDomainRestrictionMode: has('SP-003') ? 'none' : 'allowList', isLegacyAuthProtocolsEnabled: has('SP-004'), idleSignOutEnabled: !has('SP-011') },
    siteUsage, groupActivity, groups, siteSharing,
    secureScore: [{ date: at(1), currentScore: has('MO-001') ? Math.min(pts, 130) : Math.max(pts, 160), maxScore: max, comparativeAverage: 52 }],
    alerts: [
      { id: r.uuid(), title: 'Suspicious inbox forwarding rule', severity: 'high', status: open ? 'new' : 'resolved', category: 'Exfiltration', source: 'Microsoft Defender for Office 365', createdDateTime: at(3), url: null },
      { id: r.uuid(), title: 'Unfamiliar sign-in properties', severity: 'medium', status: 'inProgress', category: 'InitialAccess', source: 'Microsoft Entra ID Protection', createdDateTime: at(6), url: null },
      { id: r.uuid(), title: 'Activity from an anonymous proxy', severity: 'medium', status: 'resolved', category: 'InitialAccess', source: 'Microsoft Defender for Cloud Apps', createdDateTime: at(19), url: null },
    ],
  };
  const collectedAt = now.toISOString();
  return Object.fromEntries(DATASET_KEYS.map((key) => {
    const gap = p.gaps[key];
    return [key, gap ? { key, status: gap.status, data: null, collectedAt, detail: gap.detail } : { key, status: 'ok', data: data[key], collectedAt }];
  })) as unknown as Datasets;
}
