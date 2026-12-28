import type { AppCredential, EntityRef } from '../types';
import { DAY, daysUntil, define, HIGH_RISK_APP_PERMISSIONS, HIGH_RISK_SCOPES, learn, n, outcome } from './helpers';

const consentDocs = { title: 'Configure how users consent to applications', url: learn('entra/identity/enterprise-apps/configure-user-consent') };
const reviewDocs = { title: 'Review permissions granted to enterprise applications', url: learn('entra/identity/enterprise-apps/manage-application-permissions') };
const credDocs = { title: 'Security best practices for application properties', url: learn('entra/identity-platform/security-best-practices-for-app-registration') };
const access = [{ framework: 'NIST-CSF-2.0' as const, ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022' as const, ref: 'A.5.15' }];
const secrets = [{ framework: 'NIST-CSF-2.0' as const, ref: 'PR.AA-01' }, { framework: 'ISO-27001-2022' as const, ref: 'A.5.17' }];
const describe = (c: AppCredential, now: Date) => { const d = daysUntil(c.endDateTime, now); return `${c.type} ${d < 0 ? `expired ${-d} days ago` : `expires in ${d} days`}`; };

export const applicationControls = [
  define({
    id: 'APP-001', title: 'User consent to applications is restricted', category: 'applications', severity: 'high',
    description: 'Checks whether users can consent to any application on their own.',
    rationale: 'Consent phishing gives an attacker lasting access to mail and files without stealing a password.',
    datasets: ['authorizationPolicy'],
    remediation: {
      summary: 'Limit user consent to verified publishers and low-impact permissions, or turn it off.',
      steps: ['Turn on the admin consent workflow so users can ask.', 'Review applications users have already approved.', 'Change the user consent setting.'],
      impact: 'Users must request approval for new applications.', effort: 'low',
    },
    references: [consentDocs], frameworks: access,
    evaluate({ data }) {
      const own = data.authorizationPolicy.permissionGrantPolicies.filter((p) => p.startsWith('ManagePermissionGrantsForSelf.'));
      const evidence = [{ dataset: 'authorizationPolicy' as const, label: 'User consent policies', value: own.join(', ') || 'None' }];
      if (!own.length) return outcome('PASS', 'Users cannot consent to applications.', evidence);
      if (own.some((p) => p.endsWith('microsoft-user-default-legacy'))) return outcome('FAIL', 'Users can consent to any application.', evidence);
      if (own.every((p) => /microsoft-user-default-(low|recommended)$/.test(p))) return outcome('PASS', 'User consent is limited by a Microsoft-managed policy.', evidence);
      return outcome('WARNING', 'User consent follows a custom policy that should be reviewed.', evidence);
    },
  }),
  define({
    id: 'APP-002', title: 'Users cannot register applications', category: 'applications', severity: 'medium',
    description: 'Checks whether ordinary users can create app registrations.',
    rationale: 'Self-registered applications end up without an owner, a purpose or a plan for their credentials.',
    datasets: ['authorizationPolicy'],
    remediation: {
      summary: 'Turn off app registration for users and give developers the Application Developer role.',
      steps: ['Assign Application Developer to people who need it.', 'Set "Users can register applications" to No.'],
      impact: 'Users without the role can no longer create app registrations.', effort: 'low',
    },
    references: [{ title: 'Default user permissions', url: learn('entra/fundamentals/users-default-permissions') }], frameworks: access,
    evaluate({ data }) {
      const on = data.authorizationPolicy.allowedToCreateApps;
      const evidence = [{ dataset: 'authorizationPolicy' as const, label: 'allowedToCreateApps', value: on }];
      return on ? outcome('FAIL', 'Any user can register applications.', evidence) : outcome('PASS', 'Users cannot register applications.', evidence);
    },
  }),
  define({
    id: 'APP-003', title: 'Application credentials are not about to expire', category: 'applications', severity: 'medium',
    description: 'Finds secrets and certificates that expire inside the configured window, or already have.',
    rationale: 'An expired credential stops integrations without warning, often at night or during a holiday.',
    datasets: ['applications'],
    remediation: {
      summary: 'Renew credentials that are in use and delete the rest.',
      steps: ['Ask the application owner whether the credential is used.', 'Add a new credential and update the application.', 'Remove the old one after testing.'],
      impact: 'The integration stops if the new credential is not rolled out before the old one is removed.', effort: 'medium',
    },
    references: [credDocs], frameworks: secrets,
    evaluate({ data, now, settings }) {
      const hits: EntityRef[] = []; let expired = 0, soon = 0;
      for (const a of data.applications) {
        const newest = [...a.credentials].sort((x, y) => y.endDateTime.localeCompare(x.endDateTime))[0];
        if (!newest) continue;
        const d = daysUntil(newest.endDateTime, now);
        if (d > settings.credentialWarningDays) continue;
        if (d < 0) expired++; else soon++;
        hits.push({ type: 'app', id: a.id, name: a.displayName, detail: describe(newest, now) });
      }
      const evidence = [
        { dataset: 'applications' as const, label: 'App registrations', value: data.applications.length },
        { dataset: 'applications' as const, label: `Newest credential expires within ${settings.credentialWarningDays} days`, value: soon },
        { dataset: 'applications' as const, label: 'All credentials expired', value: expired },
      ];
      if (soon) return outcome('FAIL', `${n(soon, 'application')} will lose ${soon === 1 ? 'its' : 'their'} last valid credential within ${settings.credentialWarningDays} days.`, evidence, hits);
      if (expired) return outcome('WARNING', `${n(expired, 'application has', 'applications have')} only expired credentials.`, evidence, hits);
      return outcome('PASS', 'No application credential is about to expire.', evidence);
    },
  }),
  define({
    id: 'APP-004', title: 'High-impact application permissions are justified', category: 'applications', severity: 'high', copilot: 'oversharing',
    description: 'Finds third-party and internal applications with tenant-wide permissions to change the directory or read mail and files.',
    rationale: 'Application permissions work without a user. A leaked credential gives access to every mailbox or site at once.',
    datasets: ['servicePrincipals'],
    remediation: {
      summary: 'Reduce permissions to what each application needs.',
      steps: ['Confirm the owner and purpose of each application.', 'Replace broad permissions with scoped ones, such as Sites.Selected or RBAC for Applications in Exchange Online.', 'Remove permissions that are not used.'],
      impact: 'An application fails if it still needs a removed permission.', effort: 'high',
    },
    references: [reviewDocs], frameworks: access,
    evaluate({ data }) {
      const apps = data.servicePrincipals.filter((s) => !s.microsoftFirstParty && s.accountEnabled);
      const hits = apps.map((s) => ({ s, p: s.applicationPermissions.filter((x) => HIGH_RISK_APP_PERMISSIONS.has(x)) })).filter((x) => x.p.length);
      const evidence = [
        { dataset: 'servicePrincipals' as const, label: 'Enabled non-Microsoft applications', value: apps.length },
        { dataset: 'servicePrincipals' as const, label: 'With high-impact permissions', value: hits.length },
      ];
      if (!hits.length) return outcome('PASS', 'No application has high-impact permissions.', evidence);
      return outcome('FAIL', `${n(hits.length, 'application has', 'applications have')} high-impact permissions.`, evidence, hits.map(({ s, p }) => ({ type: 'app', id: s.id, name: s.displayName, detail: p.join(', ') })));
    },
  }),
  define({
    id: 'APP-005', title: 'Client secrets are short-lived', category: 'applications', severity: 'medium',
    description: 'Finds valid client secrets with a lifetime of more than one year.',
    rationale: 'The longer a secret lives, the more places it is copied to and the longer a leak stays useful.',
    datasets: ['applications'],
    remediation: {
      summary: 'Move to managed identities or certificates, or shorten secret lifetimes.',
      steps: ['Use a managed identity for workloads in Azure.', 'Use certificates elsewhere.', 'Set an app management policy that limits secret lifetime.'],
      impact: 'Applications need a credential update.', effort: 'medium',
    },
    references: [credDocs], frameworks: secrets,
    evaluate({ data, now }) {
      const hits: EntityRef[] = [];
      for (const a of data.applications) {
        const long = a.credentials.find((c) => c.type === 'secret' && c.startDateTime && new Date(c.endDateTime) > now && (new Date(c.endDateTime).getTime() - new Date(c.startDateTime).getTime()) / DAY > 366);
        if (long) hits.push({ type: 'app', id: a.id, name: a.displayName, detail: `Secret lifetime ${Math.round((new Date(long.endDateTime).getTime() - new Date(long.startDateTime!).getTime()) / DAY)} days` });
      }
      const evidence = [{ dataset: 'applications' as const, label: 'Applications with a secret valid for over a year', value: hits.length }];
      if (!hits.length) return outcome('PASS', 'No valid client secret lives longer than a year.', evidence);
      return outcome('FAIL', `${n(hits.length, 'application has', 'applications have')} a client secret valid for more than a year.`, evidence, hits);
    },
  }),
  define({
    id: 'APP-006', title: 'App registrations have an owner', category: 'applications', severity: 'low',
    description: 'Finds app registrations without an owner.',
    rationale: 'Nobody gets asked when the credential expires or the permissions need review.',
    datasets: ['applications'],
    remediation: {
      summary: 'Assign at least two owners, or remove the application.',
      steps: ['Use the sign-in log to see whether the application is used.', 'Assign owners who know it.', 'Delete applications nobody claims, after a period disabled.'],
      impact: 'Owners can change the application, so choose them with care.', effort: 'low',
    },
    references: [credDocs], frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'ID.AM-08' }, { framework: 'ISO-27001-2022', ref: 'A.5.9' }],
    evaluate({ data }) {
      const hits = data.applications.filter((a) => a.ownerCount === 0);
      const evidence = [
        { dataset: 'applications' as const, label: 'App registrations', value: data.applications.length },
        { dataset: 'applications' as const, label: 'Without owner', value: hits.length },
      ];
      if (!data.applications.length) return outcome('NOT_APPLICABLE', 'The tenant has no app registrations.', evidence);
      if (!hits.length) return outcome('PASS', 'Every app registration has an owner.', evidence);
      return outcome('FAIL', `${n(hits.length, 'app registration has', 'app registrations have')} no owner.`, evidence, hits.map((a) => ({ type: 'app', id: a.id, name: a.displayName, detail: 'No owner' })));
    },
  }),
  define({
    id: 'APP-007', title: 'Tenant-wide delegated consent is limited', category: 'applications', severity: 'medium',
    description: 'Finds non-Microsoft applications with sensitive delegated scopes approved for every user.',
    rationale: 'Tenant-wide consent lets the application act for any user who signs in to it.',
    datasets: ['servicePrincipals'],
    remediation: {
      summary: 'Remove sensitive scopes that are not needed and limit who can use the application.',
      steps: ['Review each application with its owner.', 'Require user assignment on the enterprise application.', 'Revoke scopes that are not used.'],
      impact: 'Users may have to consent again, or lose a feature.', effort: 'medium',
    },
    references: [reviewDocs], frameworks: access,
    evaluate({ data }) {
      const hits = data.servicePrincipals.filter((s) => !s.microsoftFirstParty && s.accountEnabled).map((s) => ({ s, p: s.tenantWideScopes.filter((x) => HIGH_RISK_SCOPES.has(x)) })).filter((x) => x.p.length);
      const evidence = [{ dataset: 'servicePrincipals' as const, label: 'Applications with sensitive tenant-wide scopes', value: hits.length }];
      if (!hits.length) return outcome('PASS', 'No application has sensitive tenant-wide delegated consent.', evidence);
      return outcome('FAIL', `${n(hits.length, 'application has', 'applications have')} sensitive scopes approved for all users.`, evidence, hits.map(({ s, p }) => ({ type: 'app', id: s.id, name: s.displayName, detail: p.join(', ') })));
    },
  }),
];
