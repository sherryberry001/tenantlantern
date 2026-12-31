/* eslint-disable @typescript-eslint/no-explicit-any -- raw Graph payloads are normalised here and nowhere else */
import { DATASET_KEYS, DATASETS, type PermissionTier } from '../datasets';
import type { Application, CaPolicy, DatasetKey, DatasetMap, Datasets, DirectoryChange, DirectoryUser, GroupActivity, M365Group, PolicyGroup, RoleAssignment, ServicePrincipal, SharePointSettings, SiteSharing, SiteUsage } from '../types';
import { LOG_DAYS, usedActivities } from '../who-changed';
import { API_APP_IDS } from '../microsoft-apis';
import { type DnsLookup, readMailDomains } from './mail-dns';
import { GraphClient, GraphError, mapLimit } from './client';

type Collected<K extends DatasetKey> = { data: DatasetMap[K]; partial?: string };
type Collectors = { [K in DatasetKey]: (g: GraphClient, dns?: DnsLookup) => Promise<Collected<K>> };

const MICROSOFT_TENANTS = new Set(['f8cdef31-a31e-4b4a-93e4-5f571e91255a', '72f988bf-86f1-41af-91ab-2d7cd011db47']);
const MAX_GROUPS = 1000, MAX_SITES = 200, MAX_EVENTS = 10_000;
const AUDIT = ['Policy', 'AuthorizationPolicy', 'RoleManagement', 'ApplicationManagement', 'GroupManagement', 'UserManagement'].map((c) => `category eq '${c}'`).join(' or ');
/** Properties that say which objects an event was about, besides its targets. */
const ABOUT = new Set(['Group.ObjectID', 'ServicePrincipal.ObjectID', 'Role.ObjectID', 'Role.TemplateId']), GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
/** Larger groups keep their counts only. An incomplete list would look like missing access. */
const MAX_MEMBERS = 5000;
/** Graph returns at most this many owners when they are expanded. */
const EXPANDED = 20;
const limited = (complete: boolean, what: string) => (complete ? undefined : `Only the first ${what} were read`);
const latest = (...d: (string | null | undefined)[]) => d.filter((x): x is string => !!x).sort().at(-1) ?? null;

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]]; let cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell);
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head!.length).map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])));
}

const userFields = 'id,displayName,userPrincipalName,userType,accountEnabled,createdDateTime,onPremisesSyncEnabled,externalUserState,assignedLicenses';
const toUser = (u: any, activity: boolean): DirectoryUser => ({
  id: u.id, displayName: u.displayName ?? u.userPrincipalName, userPrincipalName: u.userPrincipalName, userType: u.userType === 'Guest' ? 'Guest' : 'Member',
  accountEnabled: !!u.accountEnabled, createdDateTime: u.createdDateTime, onPremisesSyncEnabled: !!u.onPremisesSyncEnabled, externalUserState: u.externalUserState ?? null,
  assignedSkuIds: (u.assignedLicenses ?? []).map((l: any) => l.skuId),
  lastSignIn: activity ? latest(u.signInActivity?.lastSignInDateTime, u.signInActivity?.lastNonInteractiveSignInDateTime, u.signInActivity?.lastSuccessfulSignInDateTime) : undefined,
});
const groupFilter = "$filter=groupTypes/any(c:c eq 'Unified')";

/** "all" only when both kinds of guest are named, from every organisation. */
/** What a policy does with a session that has started. */
function sessionLimits(s: any): string[] {
  const f = s?.signInFrequency, on = (x: any) => !!x && x.isEnabled !== false, unit = f?.type === 'days' ? 'day' : 'hour';
  return [
    ...(on(f) ? [f.frequencyInterval === 'everyTime' ? 'sign in again every time' : f.value === 1 ? `sign in again every ${unit}` : `sign in again every ${f.value} ${unit}s`] : []),
    ...(on(s?.persistentBrowser) ? [s.persistentBrowser.mode === 'never' ? 'the browser forgets the sign-in when it closes' : 'the browser stays signed in'] : []),
    ...(on(s?.applicationEnforcedRestrictions) ? ['limits set in SharePoint and Exchange apply'] : []), ...(on(s?.cloudAppSecurity) ? ['Defender for Cloud Apps controls the session'] : []),
    ...(on(s?.secureSignInSession) ? ['the sign-in only works on the same device'] : []), ...(s?.continuousAccessEvaluation?.mode ? ['continuous access evaluation is changed'] : []), ...(s?.disableResilienceDefaults === true ? ['no sign-in during an outage in Entra ID'] : []),
  ];
}
const outside = (x: any): 'all' | 'some' | null => {
  if (!x) return null; const kinds = String(x.guestOrExternalUserTypes ?? '').split(',').map((k) => k.trim());
  return kinds.includes('b2bCollaborationGuest') && kinds.includes('internalGuest') && (x.externalTenants?.membershipKind ?? 'all') === 'all' ? 'all' : 'some';
};

export const liveCollectors: Collectors = {
  async organisation(g) {
    const o = (await g.list<any>('/organization?$select=id,displayName,verifiedDomains')).items[0];
    if (!o) throw new GraphError(404, 'NoOrganisation', 'No organisation was returned.');
    return { data: { id: o.id, displayName: o.displayName, domains: (o.verifiedDomains ?? []).map((d: any) => d.name) } };
  },
  async mailDomains(g, dns) {
    const names: string[] = (await g.list<any>('/organization?$select=id,verifiedDomains')).items.flatMap((o) => (o.verifiedDomains ?? []).map((d: any) => String(d.name).toLowerCase()));
    if (!dns) throw new GraphError(0, 'DnsNotAvailable', 'DNS lookups are not available here.');
    return readMailDomains(names, dns);
  },
  async users(g) {
    try {
      const r = await g.list<any>(`/users?$select=${userFields},signInActivity&$top=500`);
      return { data: r.items.map((u) => toUser(u, true)), partial: limited(r.complete, '50 000 users') };
    } catch (e) {
      if (!(e instanceof GraphError && e.unlicensed)) throw e;
      const r = await g.list<any>(`/users?$select=${userFields}&$top=999`);
      return { data: r.items.map((u) => toUser(u, false)), partial: 'Sign-in activity needs Entra ID P1' };
    }
  },
  async mfaRegistration(g) {
    const r = await g.list<any>('/reports/authenticationMethods/userRegistrationDetails?$top=999');
    return { partial: limited(r.complete, '50 000 users'), data: r.items.map((m) => ({ id: m.id, userPrincipalName: m.userPrincipalName, isAdmin: !!m.isAdmin, isMfaRegistered: !!m.isMfaRegistered, isMfaCapable: !!m.isMfaCapable, isPasswordlessCapable: !!m.isPasswordlessCapable, methods: m.methodsRegistered ?? [] })) };
  },
  async roleAssignments(g) {
    const [defs, raw] = await Promise.all([g.list<any>('/roleManagement/directory/roleDefinitions?$select=id,displayName'), g.list<any>('/roleManagement/directory/roleAssignments?$expand=principal')]);
    const names = new Map(defs.items.map((d) => [d.id, d.displayName]));
    const out: RoleAssignment[] = []; let failed = 0;
    await mapLimit(raw.items, 4, async (a) => {
      const type = String(a.principal?.['@odata.type'] ?? '');
      const base = { roleId: a.roleDefinitionId, roleName: names.get(a.roleDefinitionId) ?? a.roleDefinitionId, scope: a.directoryScopeId ?? '/' };
      if (!type.endsWith('.group')) { out.push({ ...base, id: a.id, principalId: a.principalId, principalName: a.principal?.displayName ?? a.principalId, principalType: type.endsWith('.servicePrincipal') ? 'servicePrincipal' : 'user' }); return; }
      out.push({ ...base, id: a.id, principalId: a.principalId, principalName: a.principal?.displayName ?? a.principalId, principalType: 'group' });
      try {
        const m = await g.list<any>(`/groups/${a.principalId}/transitiveMembers/microsoft.graph.user?$select=id,displayName`);
        for (const u of m.items) out.push({ ...base, id: `${a.id}:${u.id}`, principalId: u.id, principalName: u.displayName ?? u.id, principalType: 'user' });
      } catch { failed++; }
    });
    return { data: out, partial: failed ? `Members of ${failed} role-assignable groups could not be read` : undefined };
  },
  async caPolicies(g) {
    const r = await g.list<any>('/identity/conditionalAccess/policies');
    return { data: r.items.map((p): CaPolicy => {
      const c = p.conditions ?? {}, u = c.users ?? {}, a = c.applications ?? {}, gc = p.grantControls;
      const only = (x: any, all: string) => !!x && !((x.includeLocations ?? x.includePlatforms ?? []).includes(all) && !(x.excludeLocations ?? x.excludePlatforms ?? []).length);
      const guests = !!u.includeGuestsOrExternalUsers || !!u.excludeGuestsOrExternalUsers;
      return {
        id: p.id, displayName: p.displayName, state: p.state, includeUsers: u.includeUsers ?? [], excludeUsers: u.excludeUsers ?? [], includeGroups: u.includeGroups ?? [], excludeGroups: u.excludeGroups ?? [], includeRoles: u.includeRoles ?? [],
        includeApps: a.includeApplications ?? [], excludeApps: a.excludeApplications ?? [], clientAppTypes: c.clientAppTypes ?? [], signInRiskLevels: c.signInRiskLevels ?? [], userRiskLevels: c.userRiskLevels ?? [],
        transferMethods: String(c.authenticationFlows?.transferMethods ?? '').split(',').filter((x) => x && x !== 'none'),
        grantControls: [...(gc?.builtInControls ?? []), ...(gc?.termsOfUse?.length ? ['termsOfUse'] : []), ...(gc?.customAuthenticationFactors?.length ? ['custom'] : [])],
        grantOperator: gc?.operator ?? null, authenticationStrength: gc?.authenticationStrength?.displayName ?? (gc?.authenticationStrength ? 'custom' : null),
        narrowed: only(c.locations, 'All') || only(c.platforms, 'all') || !!c.devices?.deviceFilter || !!a.applicationFilter || guests || !!(a.excludeApplications ?? []).length || !!c.insiderRiskLevels,
        limits: [...(only(c.locations, 'All') ? ['some places'] : []), ...(only(c.platforms, 'all') ? ['some kinds of devices'] : []), ...(c.devices?.deviceFilter ? ['devices that match a filter'] : []), ...(a.applicationFilter ? ['apps that match a filter'] : []), ...(c.insiderRiskLevels ? ['people with an insider risk'] : [])],
        excludeRoles: u.excludeRoles ?? [], guests: { include: outside(u.includeGuestsOrExternalUsers), exclude: outside(u.excludeGuestsOrExternalUsers) },
        session: sessionLimits(p.sessionControls), changed: p.modifiedDateTime ?? p.createdDateTime ?? null,
      };
    }) };
  },
  async policyGroups(g) {
    const r = await g.list<any>('/identity/conditionalAccess/policies'), found = new Set<string>(r.items.flatMap((p) => [...(p.conditions?.users?.includeGroups ?? []), ...(p.conditions?.users?.excludeGroups ?? [])])); let failed = 0;
    const data = await mapLimit([...found], 4, async (id): Promise<PolicyGroup> => {
      let displayName = 'Group without a readable name', more: Partial<PolicyGroup> = {};
      try {
        const x = await g.get<any>(`/groups/${id}?$select=id,displayName,visibility,groupTypes,isAssignableToRole,onPremisesSyncEnabled`); displayName = x.displayName ?? displayName;
        if (x.groupTypes) more = { kind: x.groupTypes.includes('Unified') ? 'm365' : 'security', visibility: x.visibility ?? null, dynamic: x.groupTypes.includes('DynamicMembership'), synced: !!x.onPremisesSyncEnabled, locked: !!x.isAssignableToRole };
        // Owners that cannot be read are left out, and shown as not known.
        try { const o = await g.list<any>(`/groups/${id}/owners?$select=id`); if (o.complete) more.ownerIds = o.items.map((u) => u.id); } catch { /* not known */ }
        const m = await g.list<any>(`/groups/${id}/transitiveMembers/microsoft.graph.user?$select=id&$top=999`);
        if (!m.complete) failed++;
        return { id, displayName, memberIds: m.complete ? m.items.map((u) => u.id) : null, ...more };
      } catch (e) {
        // A deleted group stays in the policy and covers nobody.
        if (e instanceof GraphError && e.status === 404) return { id, displayName: 'Deleted group', memberIds: [] };
        failed++; return { id, displayName, memberIds: null, ...more };
      }
    });
    return { data, partial: failed ? `Members of ${failed} ${failed === 1 ? 'group' : 'groups'} could not be read` : undefined };
  },
  async securityDefaults(g) { return { data: { isEnabled: !!(await g.get<any>('/policies/identitySecurityDefaultsEnforcementPolicy')).isEnabled } }; },
  async authorizationPolicy(g) {
    const raw = await g.get<any>('/policies/authorizationPolicy'), p = Array.isArray(raw.value) ? raw.value[0] : raw, d = p.defaultUserRolePermissions ?? {};
    return { data: { allowInvitesFrom: p.allowInvitesFrom, guestUserRoleId: p.guestUserRoleId, allowedToCreateApps: !!d.allowedToCreateApps, permissionGrantPolicies: d.permissionGrantPoliciesAssigned ?? [] } };
  },
  async applications(g) {
    const r = await g.list<any>('/applications?$select=id,appId,displayName,createdDateTime,passwordCredentials,keyCredentials&$expand=owners($select=id)&$top=100');
    const cred = (type: 'secret' | 'certificate') => (c: any) => ({ keyId: c.keyId, type, startDateTime: c.startDateTime ?? null, endDateTime: c.endDateTime });
    return { partial: limited(r.complete, '50 000 applications'), data: r.items.map((a): Application => ({ id: a.id, appId: a.appId, displayName: a.displayName, createdDateTime: a.createdDateTime, ownerCount: (a.owners ?? []).length, ownerIds: (a.owners ?? []).map((o: { id: string }) => o.id), credentials: [...(a.passwordCredentials ?? []).map(cred('secret')), ...(a.keyCredentials ?? []).map(cred('certificate'))].filter((c) => c.endDateTime) })) };
  },
  async servicePrincipals(g) {
    const r = await g.list<any>('/servicePrincipals?$select=id,appId,displayName,appOwnerOrganizationId,publisherName,verifiedPublisher,accountEnabled&$top=500');
    const granted = new Map<string, string[]>(), scopes = new Map<string, string[]>();
    for (const appId of API_APP_IDS) {
      const sp = r.items.find((s) => s.appId === appId);
      if (!sp) continue;
      const roles = new Map(((await g.get<any>(`/servicePrincipals/${sp.id}?$select=id,appRoles`)).appRoles ?? []).map((x: any) => [x.id, x.value as string]));
      for (const a of (await g.list<any>(`/servicePrincipals/${sp.id}/appRoleAssignedTo?$top=500`)).items) {
        if (a.principalType !== 'ServicePrincipal') continue;
        granted.set(a.principalId, [...(granted.get(a.principalId) ?? []), (roles.get(a.appRoleId) as string) ?? a.appRoleId]);
      }
    }
    for (const o of (await g.list<any>("/oauth2PermissionGrants?$filter=consentType eq 'AllPrincipals'")).items) scopes.set(o.clientId, [...(scopes.get(o.clientId) ?? []), ...String(o.scope ?? '').split(' ').filter(Boolean)]);
    return { partial: limited(r.complete, '50 000 applications'), data: r.items.map((s): ServicePrincipal => ({ id: s.id, appId: s.appId, displayName: s.displayName, publisher: s.verifiedPublisher?.displayName ?? s.publisherName ?? null, verifiedPublisher: !!s.verifiedPublisher?.verifiedPublisherId, microsoftFirstParty: MICROSOFT_TENANTS.has(s.appOwnerOrganizationId), accountEnabled: !!s.accountEnabled, applicationPermissions: [...new Set(granted.get(s.id) ?? [])], tenantWideScopes: [...new Set(scopes.get(s.id) ?? [])] })) };
  },
  async appSignIns(g) {
    // Only in beta. The client accepts a full address on the same host.
    const r = await g.list<any>('https://graph.microsoft.com/beta/reports/servicePrincipalSignInActivities');
    const at = (x: any): string | null => x?.lastSignInDateTime ?? null;
    return { partial: limited(r.complete, '50 000 applications'), data: r.items.filter((a) => a.appId).map((a) => {
      const asApp = at(a.applicationAuthenticationClientSignInActivity), forUser = at(a.delegatedClientSignInActivity);
      return { appId: a.appId, asApp, forUser, last: latest(at(a.lastSignInActivity), asApp, forUser, at(a.applicationAuthenticationResourceSignInActivity), at(a.delegatedResourceSignInActivity)) };
    }) };
  },
  async riskyUsers(g) {
    const r = await g.list<any>('/identityProtection/riskyUsers?$top=500');
    return { partial: limited(r.complete, '50 000 users'), data: r.items.map((u) => ({ id: u.id, userPrincipalName: u.userPrincipalName, riskLevel: u.riskLevel, riskState: u.riskState, riskLastUpdated: u.riskLastUpdatedDateTime })) };
  },
  async skus(g) {
    const r = await g.list<any>('/subscribedSkus');
    return { data: r.items.filter((s) => s.appliesTo !== 'Company').map((s) => ({ skuId: s.skuId, skuPartNumber: s.skuPartNumber, enabled: s.prepaidUnits?.enabled ?? 0, consumed: s.consumedUnits ?? 0, servicePlans: (s.servicePlans ?? []).map((p: any) => p.servicePlanName) })) };
  },
  async sharepointSettings(g) {
    const raw = await g.get<any>('/admin/sharepoint/settings'), s = raw.value && !Array.isArray(raw.value) ? raw.value : raw;
    if (!s.sharingCapability) throw new GraphError(0, 'UnexpectedResponse', 'The sharing level is missing from the response.');
    return { data: { sharingCapability: s.sharingCapability as SharePointSettings['sharingCapability'], isResharingByExternalUsersEnabled: !!s.isResharingByExternalUsersEnabled, sharingDomainRestrictionMode: s.sharingDomainRestrictionMode ?? 'none', isLegacyAuthProtocolsEnabled: !!s.isLegacyAuthProtocolsEnabled, idleSignOutEnabled: !!s.idleSessionSignOut?.isEnabled } };
  },
  async siteUsage(g) {
    const rows = parseCsv(await g.report("/reports/getSharePointSiteUsageDetail(period='D180')")).filter((r) => r['Is Deleted'] !== 'True');
    // Microsoft can leave out addresses while everything else is readable. Hidden names replace owners with a hash.
    const owner = (r: Record<string, string>) => r['Owner Display Name'] || r['Owner Principal Name'] || '';
    const hidden = rows.some((r) => /^[0-9A-F]{32}$/i.test(owner(r))) || (rows.length > 0 && rows.every((r) => !r['Site URL'] && !owner(r)));
    return { partial: hidden ? 'The tenant hides names in usage reports' : undefined, data: rows.map((r): SiteUsage => {
      const url = r['Site URL'] ?? '', id = r['Site Id'] ?? url;
      return { id, name: decodeURIComponent(url.split('/').filter(Boolean).at(-1) ?? '') || `Site ${id.slice(0, 8)}${owner(r) && !hidden ? `, owner ${owner(r)}` : ''}`, url, owner: owner(r) || null, lastActivity: r['Last Activity Date'] || null, fileCount: Number(r['File Count']) || 0, storageBytes: Number(r['Storage Used (Byte)']) || 0, template: r['Root Web Template'] ?? '' };
    }) };
  },
  async groupActivity(g) {
    const rows = parseCsv(await g.report("/reports/getOffice365GroupsActivityDetail(period='D180')")).filter((r) => r['Is Deleted'] !== 'True' && r['Group Id']);
    let teams: Map<string, string | null> | null = null;
    try { teams = new Map(parseCsv(await g.report("/reports/getTeamsTeamActivityDetail(period='D180')")).map((r) => [r['Team Id'] ?? '', r['Last Activity Date'] || null])); } catch (e) { if (e instanceof GraphError && e.forbidden) throw e; }
    return { partial: teams ? undefined : 'Chat and meetings in teams could not be read', data: rows.map((r): GroupActivity => { const id = r['Group Id']!, team = teams?.get(id); return { id, group: r['Last Activity Date'] || null, ...(team !== undefined ? { team } : {}), files: Number(r['SharePoint Total File Count']) || 0, storageBytes: Number(r['SharePoint Site Storage Used (Byte)']) || 0 }; }) };
  },
  async groups(g) {
    const r = await g.list<any>(`/groups?${groupFilter}&$select=id,displayName,visibility,assignedLabels,resourceProvisioningOptions,createdDateTime&$expand=owners($select=id)&$top=100`, { max: MAX_GROUPS });
    let failed = 0, large = 0;
    const data = await mapLimit(r.items, 5, async (x): Promise<M365Group> => {
      let members: any[] = [], owners: any[] = x.owners ?? [], known = true;
      try {
        const m = await g.list<any>(`/groups/${x.id}/members/microsoft.graph.user?$select=id,userType&$top=999`);
        members = m.items;
        if (!m.complete || members.length > MAX_MEMBERS) { known = false; large++; }
        if (owners.length >= EXPANDED) owners = (await g.list<any>(`/groups/${x.id}/owners?$select=id&$top=999`)).items;
      } catch { failed++; known = false; }
      return { id: x.id, displayName: x.displayName, ...(x.createdDateTime ? { created: x.createdDateTime } : {}), visibility: x.visibility ?? 'Private', ownerCount: owners.length, memberCount: members.length, guestIds: members.filter((m) => m.userType === 'Guest').map((m) => m.id), ...(known ? { memberIds: members.map((m) => m.id), ownerIds: owners.map((o) => o.id) } : {}), sensitivityLabel: x.assignedLabels?.[0]?.displayName ?? null, isTeam: (x.resourceProvisioningOptions ?? []).includes('Team') };
    });
    return { data, partial: failed ? `Members of ${failed} groups could not be read` : large ? `Members of ${large} very large groups were not stored` : limited(r.complete, `${MAX_GROUPS} groups`) };
  },
  async siteSharing(g) {
    const r = await g.list<any>(`/groups?${groupFilter}&$select=id,displayName&$top=100`, { max: MAX_SITES });
    let failed = 0;
    const data = (await mapLimit(r.items, 4, async (x): Promise<SiteSharing | null> => {
      try {
        const site = await g.get<any>(`/groups/${x.id}/sites/root?$select=id,webUrl,displayName`);
        const items = (await g.list<any>(`/sites/${site.id}/drive/root/children?$select=id,shared&$top=200`, { max: 1000 })).items;
        return { siteId: site.id, siteName: site.displayName ?? x.displayName, siteUrl: site.webUrl, groupId: x.id, anonymousItems: items.filter((i) => i.shared?.scope === 'anonymous').length, organisationItems: items.filter((i) => i.shared?.scope === 'organization').length, itemsScanned: items.length };
      } catch (e) { if (e instanceof GraphError && e.forbidden) throw e; failed++; return null; }
    })).filter((x): x is SiteSharing => !!x);
    return { data, partial: `Only the top level of ${data.length} group site libraries was scanned${failed ? `, and ${failed} sites failed` : ''}` };
  },
  async secureScore(g) {
    // comparativeAverage stays null until its unit is confirmed against a real tenant.
    const r = await g.get<any>('/security/secureScores?$top=1');
    return { data: (r.value ?? []).map((s: any) => ({ date: s.createdDateTime, currentScore: s.currentScore, maxScore: s.maxScore, comparativeAverage: null })) };
  },
  async alerts(g) {
    const r = await g.list<any>("/security/alerts_v2?$filter=status ne 'resolved'&$top=200", { max: 2000 });
    return { partial: limited(r.complete, '2 000 alerts'), data: r.items.map((a) => ({ id: a.id, title: a.title, severity: a.severity, status: a.status, category: a.category ?? '', source: a.serviceSource ?? '', createdDateTime: a.createdDateTime, url: a.alertWebUrl ?? null })) };
  },
  async directoryChanges(g) {
    const since = `${new Date(Date.now() - LOG_DAYS * 86_400_000).toISOString().slice(0, 19)}Z`;
    const r = await g.list<any>(`/auditLogs/directoryAudits?$filter=activityDateTime ge ${since} and (${AUDIT})&$orderby=activityDateTime desc&$top=999`, { max: MAX_EVENTS });
    return { partial: r.complete ? undefined : `Only the latest ${MAX_EVENTS.toLocaleString('en-US').replace(',', ' ')} events were read`, data: r.items.filter((e) => e.result === 'success').flatMap((e): DirectoryChange[] => {
      const targets: any[] = e.targetResources ?? [], props: any[] = targets.flatMap((t) => t.modifiedProperties ?? []), user = e.initiatedBy?.user, app = e.initiatedBy?.app, person = !!(user?.id || user?.userPrincipalName);
      const about = props.filter((p) => ABOUT.has(p.displayName)).flatMap((p) => `${p.oldValue ?? ''} ${p.newValue ?? ''}`.match(GUID) ?? []);
      return usedActivities(String(e.activityDisplayName ?? ''), props.map((p) => p.displayName)).map((activity) => ({ at: e.activityDateTime, activity, app: !person, by: (person ? user.displayName || user.userPrincipalName : app?.displayName) || null, byId: (person ? user.id : app?.servicePrincipalId) || null, targets: [...new Set([...targets.map((t) => t.id), ...about].filter(Boolean))] }));
    }) };
  },
};

/** Collects every dataset. One failure never stops the others, and never turns into an empty result. */
export async function collectLive(g: GraphClient, tiers: PermissionTier[], onProgress?: (done: number, total: number) => void | Promise<void>, dns?: DnsLookup): Promise<Datasets> {
  let done = 0;
  const entries = await mapLimit(DATASET_KEYS, 3, async (key) => {
    const collectedAt = new Date().toISOString();
    let entry: Record<string, unknown>;
    if (!tiers.includes(DATASETS[key].tier)) entry = { key, status: 'not_collected', data: null, collectedAt, detail: 'This permission tier is off' };
    else {
      try {
        const r = await liveCollectors[key](g, dns);
        entry = { key, status: r.partial ? 'partial' : 'ok', data: r.data, collectedAt, ...(r.partial ? { detail: r.partial } : {}) };
      } catch (e) {
        const x = e instanceof GraphError ? e : new GraphError(0, 'UnexpectedError', 'The response could not be processed.');
        entry = { key, status: x.unlicensed ? 'unlicensed' : x.forbidden ? 'forbidden' : 'error', data: null, collectedAt, detail: `${x.code}${x.status ? ` (${x.status})` : ''}` };
      }
    }
    await onProgress?.(++done, DATASET_KEYS.length);
    return [key, entry] as const;
  });
  return Object.fromEntries(entries) as unknown as Datasets;
}
