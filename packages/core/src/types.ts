/** Result states. Only PASS, WARNING and FAIL count as "assessed". */
export type ResultStatus = 'PASS' | 'FAIL' | 'WARNING' | 'NOT_APPLICABLE' | 'UNKNOWN' | 'ERROR';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];

export type Category =
  | 'identity'
  | 'privileged-access'
  | 'conditional-access'
  | 'applications'
  | 'sharepoint'
  | 'email'
  | 'data-governance'
  | 'licensing'
  | 'monitoring';

export const CATEGORY_LABELS: Record<Category, string> = {
  identity: 'Identity',
  'privileged-access': 'Privileged access',
  'conditional-access': 'Conditional Access',
  applications: 'Applications',
  sharepoint: 'SharePoint and sharing',
  email: 'Email',
  'data-governance': 'Data governance',
  licensing: 'Licensing',
  monitoring: 'Monitoring',
};

/* ---------- Normalised evidence, independent of where it was collected ---------- */

/** What an account is for, when it is not simply a person. Someone in Lantern decides this. It is never collected. */
export type AccountKind = 'emergency' | 'service' | 'shared' | 'test';
export interface DirectoryUser {
  id: string;
  displayName: string;
  userPrincipalName: string;
  userType: 'Member' | 'Guest';
  accountEnabled: boolean;
  createdDateTime: string;
  onPremisesSyncEnabled: boolean;
  externalUserState: 'PendingAcceptance' | 'Accepted' | null;
  assignedSkuIds: string[];
  /** Latest recorded sign-in. null means none is recorded, undefined means activity could not be read. */
  lastSignIn: string | null | undefined;
  /** Only set by withKinds. */
  kind?: AccountKind;
}
export interface MfaRegistration {
  id: string;
  userPrincipalName: string;
  isAdmin: boolean;
  isMfaRegistered: boolean;
  isMfaCapable: boolean;
  isPasswordlessCapable: boolean;
  methods: string[];
}
export interface RoleAssignment {
  id: string;
  principalId: string;
  principalName: string;
  principalType: 'user' | 'group' | 'servicePrincipal';
  roleId: string;
  roleName: string;
  scope: string;
}
export interface CaPolicy {
  id: string;
  displayName: string;
  state: 'enabled' | 'disabled' | 'enabledForReportingButNotEnforced';
  includeUsers: string[];
  excludeUsers: string[];
  includeGroups: string[];
  excludeGroups: string[];
  includeRoles: string[];
  includeApps: string[];
  excludeApps: string[];
  clientAppTypes: string[];
  signInRiskLevels: string[];
  userRiskLevels: string[];
  transferMethods: string[];
  grantControls: string[];
  /** AND requires every grant control, OR only one of them. */
  grantOperator: 'AND' | 'OR' | null;
  authenticationStrength: string | null;
  /** True when a location, platform or device condition narrows where the policy applies. */
  narrowed: boolean;
  /** Why the policy is narrowed, in words, without guests and excluded apps. The fields from here on are missing in assessments older than 0.24. */
  limits?: string[];
  excludeRoles?: string[];
  /** Outside users that are named by kind. "some" means only certain kinds or organisations. */
  guests?: { include: 'all' | 'some' | null; exclude: 'all' | 'some' | null };
  /** Limits on the session, in words. Missing in assessments older than 0.30, like the date. */
  session?: string[];
  /** When someone last changed the policy, or made it. */
  changed?: string | null;
}
/** A group that a Conditional Access policy includes or excludes. */
export interface PolicyGroup {
  id: string;
  displayName: string;
  /** Everyone in it, also through other groups. null when they could not be read. */
  memberIds: string[] | null;
  /** The fields from here on are missing in assessments older than 0.59, and when they could not be read. */
  kind?: 'm365' | 'security';
  visibility?: string | null;
  /** Can be people or apps. */
  ownerIds?: string[];
  /** A rule decides who is in it. */
  dynamic?: boolean;
  /** Comes from the local Active Directory. */
  synced?: boolean;
  /** Can be given admin roles, so only the highest administrators and its owners can change it. */
  locked?: boolean;
}
export interface AuthorizationPolicy {
  allowInvitesFrom: string;
  guestUserRoleId: string;
  allowedToCreateApps: boolean;
  permissionGrantPolicies: string[];
}
export interface AppCredential {
  keyId: string;
  type: 'secret' | 'certificate';
  startDateTime: string | null;
  endDateTime: string;
}
export interface Application {
  id: string;
  appId: string;
  displayName: string;
  createdDateTime: string;
  ownerCount: number;
  /** Can be people or other apps. Missing in assessments older than 0.52. */
  ownerIds?: string[];
  credentials: AppCredential[];
}
export interface ServicePrincipal {
  id: string;
  appId: string;
  displayName: string;
  publisher: string | null;
  verifiedPublisher: boolean;
  microsoftFirstParty: boolean;
  accountEnabled: boolean;
  /** Application permissions, e.g. "Mail.ReadWrite". */
  applicationPermissions: string[];
  /** Delegated scopes consented for every user. */
  tenantWideScopes: string[];
}
/** The latest recorded sign-ins of one application. A date does not prove that the sign-in succeeded. */
export interface AppSignIn {
  appId: string;
  /** Any use at all, also when other apps sign in to this one. */
  last: string | null;
  /** The app signed in by itself, with application permissions. */
  asApp: string | null;
  /** The app signed in for a user, with delegated permissions. */
  forUser: string | null;
}
export interface RiskyUser {
  id: string;
  userPrincipalName: string;
  riskLevel: 'low' | 'medium' | 'high' | 'hidden' | 'none';
  riskState: string;
  riskLastUpdated: string;
}
export interface Sku {
  skuId: string;
  skuPartNumber: string;
  enabled: number;
  consumed: number;
  servicePlans: string[];
}
export interface SharePointSettings {
  sharingCapability:
    | 'disabled'
    | 'existingExternalUserSharingOnly'
    | 'externalUserSharingOnly'
    | 'externalUserAndGuestSharing';
  isResharingByExternalUsersEnabled: boolean;
  sharingDomainRestrictionMode: 'none' | 'allowList' | 'blockList';
  isLegacyAuthProtocolsEnabled: boolean;
  idleSignOutEnabled: boolean;
}
export interface SiteUsage {
  id: string;
  name: string;
  url: string;
  owner: string | null;
  lastActivity: string | null;
  fileCount: number;
  storageBytes: number;
  template: string;
}
/** When a team or group was last used, by its own ID. */
export interface GroupActivity {
  id: string;
  /** Mail, files or Viva Engage. null means that none is recorded. */ group: string | null;
  /** Chat and meetings in the channels. undefined when it is not a team in the report, or the report could not be read. */ team?: string | null;
  files: number; storageBytes: number;
}
export interface M365Group {
  id: string;
  displayName: string;
  visibility: 'Public' | 'Private' | 'HiddenMembership';
  ownerCount: number;
  memberCount: number;
  guestIds: string[];
  /** Missing when members or owners could not be read, the group is very large, or the assessment is older than this field. */
  memberIds?: string[];
  ownerIds?: string[];
  sensitivityLabel: string | null;
  isTeam: boolean;
  /** Missing in assessments older than 0.51. */
  created?: string;
}
export interface SiteSharing {
  siteId: string;
  siteName: string;
  siteUrl: string;
  groupId: string | null;
  anonymousItems: number;
  organisationItems: number;
  itemsScanned: number;
}
export interface SecureScore {
  date: string;
  currentScore: number;
  maxScore: number;
  comparativeAverage: number | null;
}
export interface SecurityAlert {
  id: string;
  title: string;
  severity: 'informational' | 'low' | 'medium' | 'high';
  status: string;
  category: string;
  source: string;
  createdDateTime: string;
  url: string | null;
}
export interface Organisation {
  id: string;
  displayName: string;
  domains: string[];
}

/** What public DNS says about a verified domain. Addresses at onmicrosoft.com are left out. */
export interface MailDomain {
  domain: string;
  /** Mail servers. Empty means that the domain does not receive mail. */
  mx: string[];
  /** Every SPF record. More than one is an error. */
  spf: string[];
  /** DNS lookups that the SPF record needs. null when they could not be counted. */
  spfLookups: number | null;
  /** The record that applies, and the domain it was found on. */
  dmarc: { record: string; on: string } | null;
  /** Microsoft 365 selectors that have a key. */
  dkim: string[];
}

/** One event in the Entra audit log that can explain a change. Values before and after are never kept. */
export interface DirectoryChange {
  at: string;
  activity: string;
  /** Name or sign-in name from the log. */
  by: string | null;
  byId: string | null;
  /** An app did it. It can have acted for a person. */
  app: boolean;
  /** IDs of the objects it was about. */
  targets: string[];
}

export interface DatasetMap {
  organisation: Organisation;
  /** Missing in assessments older than 0.26. */
  mailDomains: MailDomain[];
  users: DirectoryUser[];
  mfaRegistration: MfaRegistration[];
  roleAssignments: RoleAssignment[];
  caPolicies: CaPolicy[];
  /** Missing in assessments older than 0.24. */
  policyGroups: PolicyGroup[];
  securityDefaults: { isEnabled: boolean };
  authorizationPolicy: AuthorizationPolicy;
  applications: Application[];
  servicePrincipals: ServicePrincipal[];
  /** Missing in assessments older than 0.23. */
  appSignIns: AppSignIn[];
  riskyUsers: RiskyUser[];
  skus: Sku[];
  sharepointSettings: SharePointSettings;
  siteUsage: SiteUsage[];
  /** Missing in assessments older than 0.51. */
  groupActivity: GroupActivity[];
  groups: M365Group[];
  siteSharing: SiteSharing[];
  secureScore: SecureScore[];
  alerts: SecurityAlert[];
  /** Missing in assessments older than 0.42. */
  directoryChanges: DirectoryChange[];
}
export type DatasetKey = keyof DatasetMap;

/**
 * ok           complete data
 * partial      some records missing or a scan limit was reached
 * forbidden    permission not granted
 * unlicensed   the tenant lacks the licence the API needs
 * error        the call failed
 * not_collected the collector is switched off for this tenant
 */
export type DatasetStatus = 'ok' | 'partial' | 'forbidden' | 'unlicensed' | 'error' | 'not_collected';

export interface Dataset<K extends DatasetKey = DatasetKey> {
  key: K;
  status: DatasetStatus;
  data: DatasetMap[K] | null;
  collectedAt: string;
  detail?: string;
}
export type Datasets = { [K in DatasetKey]: Dataset<K> };

/* ---------- Controls ---------- */

export type EntityType = 'user' | 'guest' | 'group' | 'role' | 'app' | 'site' | 'policy' | 'sku' | 'tenant' | 'alert';
export interface EntityRef {
  type: EntityType;
  id: string;
  name: string;
  detail?: string;
}
export interface Evidence {
  dataset: DatasetKey;
  label: string;
  value: string | number | boolean;
}
export interface Outcome {
  status: 'PASS' | 'FAIL' | 'WARNING' | 'NOT_APPLICABLE';
  summary: string;
  evidence: Evidence[];
  affected?: EntityRef[];
}
export interface FrameworkRef {
  framework: 'NIST-CSF-2.0' | 'ISO-27001-2022' | 'GDPR';
  ref: string;
}
export type CopilotPillar = 'identity' | 'oversharing' | 'external' | 'protection' | 'licensing' | 'governance';

export interface ControlMeta {
  id: string;
  title: string;
  description: string;
  rationale: string;
  category: Category;
  severity: Severity;
  /** Licence needed for the control itself, beyond what its datasets need. */
  licence?: string;
  remediation: { summary: string; steps: string[]; impact: string; effort: 'low' | 'medium' | 'high' };
  references: { title: string; url: string }[];
  frameworks: FrameworkRef[];
  copilot?: CopilotPillar;
}
export interface EvalContext<K extends DatasetKey = DatasetKey> {
  now: Date;
  data: { [P in K]: DatasetMap[P] };
  settings: AssessmentSettings;
}
export interface Control<K extends DatasetKey = DatasetKey> extends ControlMeta {
  datasets: K[];
  evaluate(ctx: EvalContext<K>): Outcome;
}

export interface AssessmentSettings {
  inactiveUserDays: number;
  inactiveSiteDays: number;
  credentialWarningDays: number;
  maxGlobalAdmins: number;
}
export const DEFAULT_SETTINGS: AssessmentSettings = {
  inactiveUserDays: 90,
  inactiveSiteDays: 180,
  credentialWarningDays: 30,
  maxGlobalAdmins: 4,
};

export interface ControlResult {
  controlId: string;
  status: ResultStatus;
  summary: string;
  evidence: Evidence[];
  affected: EntityRef[];
  assessedAt: string;
}
