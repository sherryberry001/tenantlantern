import type { DatasetKey } from './types';

export type PermissionTier = 'core' | 'risk' | 'content';

export interface DatasetMeta {
  key: DatasetKey;
  label: string;
  endpoint: string;
  permissions: string[];
  licence?: string;
  tier: PermissionTier;
  docs: string;
  note?: string;
}

const learn = (p: string) => `https://learn.microsoft.com/en-us/graph/api/${p}?view=graph-rest-1.0`;

/** Single source of truth for endpoints and permissions. The permission matrix is generated from this. */
export const DATASETS: Record<DatasetKey, DatasetMeta> = {
  organisation: {
    key: 'organisation', label: 'Organisation', endpoint: 'GET /organization',
    permissions: ['Organization.Read.All'], tier: 'core', docs: learn('organization-list'),
  },
  mailDomains: {
    key: 'mailDomains', label: 'Email records in public DNS', endpoint: 'GET /organization, then DNS lookups of MX, TXT and CNAME',
    permissions: ['Organization.Read.All'], tier: 'core', docs: learn('organization-list'),
    note: 'The names of your verified domains are looked up in public DNS, through the DNS server that Lantern runs with. Nothing else is sent. Addresses at onmicrosoft.com are left out.',
  },
  users: {
    key: 'users', label: 'Users and sign-in activity', endpoint: 'GET /users',
    permissions: ['User.Read.All', 'AuditLog.Read.All'], licence: 'Entra ID P1 for sign-in activity', tier: 'core',
    docs: learn('user-list'),
  },
  mfaRegistration: {
    key: 'mfaRegistration', label: 'Authentication method registration',
    endpoint: 'GET /reports/authenticationMethods/userRegistrationDetails',
    permissions: ['AuditLog.Read.All'], licence: 'Entra ID P1', tier: 'core',
    docs: learn('authenticationmethodsroot-list-userregistrationdetails'),
    note: 'Microsoft does not report disabled users here.',
  },
  roleAssignments: {
    key: 'roleAssignments', label: 'Directory role assignments',
    endpoint: 'GET /roleManagement/directory/roleAssignments',
    permissions: ['RoleManagement.Read.Directory'], tier: 'core', docs: learn('rbacapplication-list-roleassignments'),
    note: 'Active assignments only. PIM-eligible assignments are not included.',
  },
  caPolicies: {
    key: 'caPolicies', label: 'Conditional Access policies', endpoint: 'GET /identity/conditionalAccess/policies',
    permissions: ['Policy.Read.All'], tier: 'core', docs: learn('conditionalaccessroot-list-policies'),
  },
  policyGroups: {
    key: 'policyGroups', label: 'Groups in Conditional Access policies', endpoint: 'GET /groups/{id}, /groups/{id}/transitiveMembers, /groups/{id}/owners',
    permissions: ['Policy.Read.All', 'Directory.Read.All'], tier: 'core', docs: learn('group-list-transitivemembers'),
    note: 'Only groups that a policy includes or excludes. Lantern needs them to know who a policy applies to, and who can change that.',
  },
  securityDefaults: {
    key: 'securityDefaults', label: 'Security defaults',
    endpoint: 'GET /policies/identitySecurityDefaultsEnforcementPolicy',
    permissions: ['Policy.Read.All'], tier: 'core', docs: learn('identitysecuritydefaultsenforcementpolicy-get'),
  },
  authorizationPolicy: {
    key: 'authorizationPolicy', label: 'Authorization policy', endpoint: 'GET /policies/authorizationPolicy',
    permissions: ['Policy.Read.All'], tier: 'core', docs: learn('authorizationpolicy-get'),
  },
  applications: {
    key: 'applications', label: 'App registrations', endpoint: 'GET /applications',
    permissions: ['Application.Read.All'], tier: 'core', docs: learn('application-list'),
    note: 'Credential metadata and the IDs of the owners. Secret values are never returned by Microsoft Graph.',
  },
  servicePrincipals: {
    key: 'servicePrincipals', label: 'Enterprise applications and granted permissions',
    endpoint: 'GET /servicePrincipals, /servicePrincipals/{id}/appRoleAssignments, /oauth2PermissionGrants',
    permissions: ['Application.Read.All', 'Directory.Read.All'], tier: 'core',
    docs: learn('serviceprincipal-list-approleassignments'),
  },
  appSignIns: {
    key: 'appSignIns', label: 'Application sign-in activity', endpoint: 'GET /beta/reports/servicePrincipalSignInActivities',
    permissions: ['AuditLog.Read.All'], tier: 'core',
    docs: 'https://learn.microsoft.com/en-us/graph/api/reportroot-list-serviceprincipalsigninactivities?view=graph-rest-beta',
    note: 'Microsoft only offers this as a beta, so it can change without notice, and it is not available in the US Government and China clouds. A date can come from a sign-in that did not succeed. No score depends on it.',
  },
  riskyUsers: {
    key: 'riskyUsers', label: 'Risky users', endpoint: 'GET /identityProtection/riskyUsers',
    permissions: ['IdentityRiskyUser.Read.All'], licence: 'Entra ID P2', tier: 'risk', docs: learn('riskyuser-list'),
  },
  skus: {
    key: 'skus', label: 'Subscriptions', endpoint: 'GET /subscribedSkus',
    permissions: ['LicenseAssignment.Read.All'], tier: 'core', docs: learn('subscribedsku-list'),
  },
  sharepointSettings: {
    key: 'sharepointSettings', label: 'SharePoint tenant settings', endpoint: 'GET /admin/sharepoint/settings',
    permissions: ['SharePointTenantSettings.Read.All'], tier: 'core', docs: learn('sharepointsettings-get'),
  },
  siteUsage: {
    key: 'siteUsage', label: 'SharePoint site usage report',
    endpoint: "GET /reports/getSharePointSiteUsageDetail(period='D180')",
    permissions: ['Reports.Read.All'], tier: 'core', docs: learn('reportroot-getsharepointsiteusagedetail'),
    note: 'If the tenant hides names in usage reports, site names and owners are anonymised and this is reported as partial. Microsoft can also leave out the site addresses. Lantern then shows the start of the site ID and the owner.',
  },
  groupActivity: {
    key: 'groupActivity', label: 'Activity in teams and groups',
    endpoint: "GET /reports/getOffice365GroupsActivityDetail(period='D180'), /reports/getTeamsTeamActivityDetail(period='D180')",
    permissions: ['Reports.Read.All'], tier: 'core', docs: learn('reportroot-getoffice365groupsactivitydetail'),
    note: 'Two reports that belong together: the first has mail and files, the second has chat and meetings in channels. They can be a few days old. Only dates, the number of files and the storage are kept, not the names of anyone.',
  },
  groups: {
    key: 'groups', label: 'Microsoft 365 groups', endpoint: 'GET /groups, /groups/{id}/members, /groups/{id}/owners',
    permissions: ['Directory.Read.All'], tier: 'core', docs: learn('group-list'),
    note: 'Lantern stores who owns and belongs to each group, so that it can show who reaches what. Groups with more than 5 000 members keep their counts only.',
  },
  siteSharing: {
    key: 'siteSharing', label: 'Sharing links in document libraries',
    endpoint: 'GET /groups/{id}/sites/root, /sites/{id}/drive/root/children',
    permissions: ['Sites.Read.All'], tier: 'content', docs: learn('driveitem-list-children'),
    note:
      'Sites.Read.All also allows an app to read file content. Lantern only requests item names and sharing metadata, but the permission itself is broad, so this tier is off by default. Only the top level of the default library is scanned.',
  },
  secureScore: {
    key: 'secureScore', label: 'Microsoft Secure Score', endpoint: 'GET /security/secureScores',
    permissions: ['SecurityEvents.Read.All'], tier: 'core', docs: learn('security-list-securescores'),
  },
  alerts: {
    key: 'alerts', label: 'Microsoft security alerts', endpoint: 'GET /security/alerts_v2',
    permissions: ['SecurityAlert.Read.All'], licence: 'A Microsoft Defender product that produces alerts', tier: 'risk',
    docs: learn('security-list-alerts_v2'),
  },
  directoryChanges: {
    key: 'directoryChanges', label: 'Audit log of changes in Entra ID', endpoint: 'GET /auditLogs/directoryAudits',
    permissions: ['AuditLog.Read.All'], tier: 'core', docs: learn('directoryaudit-list'),
    note: 'Used to say who made a change. Lantern keeps what was done, by whom, when and the IDs of the objects, for the kinds of changes it shows. Values before and after are not kept. Microsoft saves the log for 30 days, or 7 without Entra ID P1. Changes in SharePoint settings and DNS are not in it.',
  },
};
export const DATASET_KEYS = Object.keys(DATASETS) as DatasetKey[];

export const TIERS: Record<PermissionTier, { label: string; description: string; defaultOn: boolean }> = {
  core: { label: 'Core', description: 'Read-only configuration, directory and reporting data.', defaultOn: true },
  risk: { label: 'Risk signals', description: 'Risky users and Microsoft security alerts.', defaultOn: false },
  content: {
    label: 'Sharing links',
    description: 'Item-level sharing metadata. The Microsoft permission also allows reading file content.',
    defaultOn: false,
  },
};

export interface PermissionRow {
  permission: string;
  tier: PermissionTier;
  datasets: string[];
  adminConsent: true;
}
export function permissionMatrix(): PermissionRow[] {
  const rows = new Map<string, PermissionRow>();
  const rank: PermissionTier[] = ['core', 'risk', 'content'];
  for (const d of Object.values(DATASETS)) {
    for (const p of d.permissions) {
      const row = rows.get(p) ?? { permission: p, tier: d.tier, datasets: [], adminConsent: true as const };
      if (rank.indexOf(d.tier) < rank.indexOf(row.tier)) row.tier = d.tier;
      row.datasets.push(d.label);
      rows.set(p, row);
    }
  }
  return [...rows.values()].sort((a, b) => rank.indexOf(a.tier) - rank.indexOf(b.tier) || a.permission.localeCompare(b.permission));
}
