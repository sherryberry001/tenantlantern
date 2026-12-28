import type { DirectoryUser, EntityRef, RoleAssignment } from '../types';
import { define, GLOBAL_ADMIN, isInactive, isPrivileged, lastSeen, learn, n, outcome, userRef } from './helpers';

/** One entry per privileged user, with every privileged role that user holds. */
export function privilegedUsers(roles: RoleAssignment[], users: DirectoryUser[]) {
  const byId = new Map(users.map((u) => [u.id, u]));
  const map = new Map<string, { user: DirectoryUser; roles: string[] }>();
  for (const r of roles) {
    const user = byId.get(r.principalId);
    if (!user || !isPrivileged(r.roleId)) continue;
    const e = map.get(user.id) ?? { user, roles: [] };
    if (!e.roles.includes(r.roleName)) e.roles.push(r.roleName);
    map.set(user.id, e);
  }
  return [...map.values()];
}
const bestPractice = { title: 'Best practices for Microsoft Entra roles', url: learn('entra/identity/role-based-access-control/best-practices') };
const secureAccess = { title: 'Securing privileged access in Microsoft Entra ID', url: learn('entra/identity/role-based-access-control/security-planning') };

export const privilegedControls = [
  define({
    id: 'PA-001', title: 'The number of Global Administrators is limited', category: 'privileged-access', severity: 'high', copilot: 'identity',
    description: 'Counts enabled users with an active Global Administrator assignment.',
    rationale: 'Each Global Administrator can change anything in the tenant. Microsoft recommends fewer than five, and at least two so you are not locked out.',
    datasets: ['roleAssignments', 'users'],
    remediation: {
      summary: 'Replace Global Administrator with narrower roles where possible.',
      steps: ['List what each Global Administrator actually does.', 'Assign a narrower role that covers the task.', 'Keep two emergency access accounts.', 'Make remaining assignments eligible through Privileged Identity Management if licensed.'],
      impact: 'Administrators lose rights they may use occasionally. Confirm tasks first.', effort: 'medium',
    },
    references: [bestPractice],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.8.2' }],
    evaluate({ data, settings }) {
      const ids = new Set(data.roleAssignments.filter((r) => r.roleId === GLOBAL_ADMIN).map((r) => r.principalId));
      const ga = data.users.filter((u) => ids.has(u.id) && u.accountEnabled);
      const evidence = [
        { dataset: 'roleAssignments' as const, label: 'Enabled Global Administrators', value: ga.length },
        { dataset: 'roleAssignments' as const, label: 'Configured maximum', value: settings.maxGlobalAdmins },
      ];
      const refs = ga.map((u) => userRef(u));
      if (ga.length > settings.maxGlobalAdmins) return outcome('FAIL', `${ga.length} users are Global Administrators. The limit is ${settings.maxGlobalAdmins}.`, evidence, refs);
      if (ga.length < 2) return outcome('WARNING', `Only ${n(ga.length, 'Global Administrator')} found. You risk being locked out.`, evidence, refs);
      return outcome('PASS', `${ga.length} Global Administrators, within the limit.`, evidence);
    },
  }),
  define({
    id: 'PA-002', title: 'All administrators are registered for MFA', category: 'privileged-access', severity: 'critical', copilot: 'identity',
    description: 'Checks MFA registration for every enabled user with a privileged role.',
    rationale: 'An administrator account protected by a password alone is the shortest way to a full tenant compromise.',
    datasets: ['roleAssignments', 'users', 'mfaRegistration'],
    remediation: {
      summary: 'Register these administrators for MFA today, or remove their role.',
      steps: ['Contact each administrator directly.', 'Register a phishing-resistant method.', 'If an account cannot be registered quickly, remove the role until it is.'],
      impact: 'The administrator must have a second factor available.', effort: 'low',
    },
    references: [{ title: 'Require MFA for administrators', url: learn('entra/identity/conditional-access/policy-old-require-mfa-admin') }, secureAccess],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.2' }, { framework: 'GDPR', ref: 'Art. 32' }],
    evaluate({ data }) {
      const admins = privilegedUsers(data.roleAssignments, data.users).filter((a) => a.user.accountEnabled);
      const reg = new Map(data.mfaRegistration.map((m) => [m.id, m]));
      const missing = admins.filter((a) => reg.get(a.user.id)?.isMfaRegistered === false);
      const unknown = admins.filter((a) => !reg.has(a.user.id));
      const evidence = [
        { dataset: 'roleAssignments' as const, label: 'Enabled privileged users', value: admins.length },
        { dataset: 'mfaRegistration' as const, label: 'Without MFA', value: missing.length },
        { dataset: 'mfaRegistration' as const, label: 'Not in the registration report', value: unknown.length },
      ];
      if (missing.length) return outcome('FAIL', `${n(missing.length, 'administrator has', 'administrators have')} no MFA method.`, evidence, missing.map((a) => userRef(a.user, a.roles.join(', '))));
      if (unknown.length) return outcome('WARNING', `${n(unknown.length, 'administrator is', 'administrators are')} missing from the registration report, so MFA cannot be confirmed.`, evidence, unknown.map((a) => userRef(a.user, a.roles.join(', '))));
      if (!admins.length) return outcome('NOT_APPLICABLE', 'No enabled privileged user was found.', evidence);
      return outcome('PASS', `All ${admins.length} administrators are registered for MFA.`, evidence);
    },
  }),
  define({
    id: 'PA-003', title: 'Administrators use passwordless methods', category: 'privileged-access', severity: 'medium',
    description: 'Checks whether privileged users can sign in with a passwordless method, such as a passkey, FIDO2 key or Windows Hello for Business.',
    rationale: 'Administrators are the main target of phishing kits that relay ordinary MFA prompts.',
    datasets: ['roleAssignments', 'users', 'mfaRegistration'],
    remediation: {
      summary: 'Give administrators a FIDO2 key or passkey, then require phishing-resistant authentication.',
      steps: ['Enable passkeys in the authentication methods policy.', 'Register at least two keys per administrator.', 'Create a Conditional Access policy with the phishing-resistant authentication strength for admin roles.'],
      impact: 'Administrators need hardware keys or a supported device.', effort: 'medium',
    },
    references: [{ title: 'Require phishing-resistant MFA for administrators', url: learn('entra/identity/conditional-access/policy-admin-phish-resistant-mfa') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.5' }],
    evaluate({ data }) {
      const admins = privilegedUsers(data.roleAssignments, data.users).filter((a) => a.user.accountEnabled);
      const reg = new Map(data.mfaRegistration.map((m) => [m.id, m]));
      const known = admins.filter((a) => reg.has(a.user.id));
      const without = known.filter((a) => !reg.get(a.user.id)!.isPasswordlessCapable);
      const evidence = [
        { dataset: 'mfaRegistration' as const, label: 'Administrators in report', value: known.length },
        { dataset: 'mfaRegistration' as const, label: 'Passwordless capable', value: known.length - without.length },
      ];
      if (!known.length) return outcome('NOT_APPLICABLE', 'No administrator is in the registration report.', evidence);
      if (!without.length) return outcome('PASS', 'Every administrator can use a passwordless method.', evidence);
      return outcome('FAIL', `${n(without.length, 'administrator', 'administrators')} cannot use a passwordless method.`, evidence, without.map((a) => userRef(a.user, a.roles.join(', '))));
    },
  }),
  define({
    id: 'PA-004', title: 'Privileged accounts are cloud-only', category: 'privileged-access', severity: 'high',
    description: 'Finds privileged users that are synchronised from on-premises Active Directory.',
    rationale: 'If on-premises Active Directory is compromised, synchronised administrators give the attacker the cloud tenant as well.',
    datasets: ['roleAssignments', 'users'],
    remediation: {
      summary: 'Create separate cloud-only administrator accounts.',
      steps: ['Create a cloud-only account for each administrator.', 'Move the role assignments.', 'Remove the roles from the synchronised accounts.'],
      impact: 'Administrators get a second account to manage.', effort: 'medium',
    },
    references: [{ title: 'Protect Microsoft 365 from on-premises attacks', url: learn('entra/architecture/protect-m365-from-on-premises-attacks') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.8.2' }],
    evaluate({ data }) {
      const admins = privilegedUsers(data.roleAssignments, data.users);
      const synced = admins.filter((a) => a.user.onPremisesSyncEnabled);
      const evidence = [
        { dataset: 'roleAssignments' as const, label: 'Privileged users', value: admins.length },
        { dataset: 'users' as const, label: 'Synchronised from on-premises', value: synced.length },
      ];
      if (!synced.length) return outcome('PASS', 'No privileged user is synchronised from on-premises.', evidence);
      return outcome('FAIL', `${n(synced.length, 'privileged user is', 'privileged users are')} synchronised from on-premises.`, evidence, synced.map((a) => userRef(a.user, a.roles.join(', '))));
    },
  }),
  define({
    id: 'PA-005', title: 'Applications do not hold privileged directory roles', category: 'privileged-access', severity: 'high',
    description: 'Finds service principals with an active privileged role.',
    rationale: 'Applications cannot do MFA. Whoever has the application credential has the role.',
    datasets: ['roleAssignments'],
    remediation: {
      summary: 'Replace the directory role with the specific Graph permissions the application needs.',
      steps: ['Identify the owner and purpose of the application.', 'List the calls it makes.', 'Grant narrower permissions and test.', 'Remove the directory role.'],
      impact: 'The application stops working if it relies on rights you did not replace.', effort: 'high',
    },
    references: [bestPractice],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.8.2' }],
    evaluate({ data }) {
      const hits = data.roleAssignments.filter((r) => r.principalType === 'servicePrincipal' && isPrivileged(r.roleId));
      const evidence = [{ dataset: 'roleAssignments' as const, label: 'Applications with a privileged role', value: hits.length }];
      if (!hits.length) return outcome('PASS', 'No application holds a privileged role.', evidence);
      return outcome('FAIL', `${n(hits.length, 'privileged role is', 'privileged roles are')} assigned to applications.`, evidence, hits.map((r): EntityRef => ({ type: 'app', id: r.principalId, name: r.principalName, detail: r.roleName })));
    },
  }),
  define({
    id: 'PA-006', title: 'Guests do not hold administrator roles', category: 'privileged-access', severity: 'critical', copilot: 'external',
    description: 'Finds guest accounts with a privileged role.',
    rationale: 'The guest account is protected by another organisation. If it is compromised there, your tenant is compromised here.',
    datasets: ['roleAssignments', 'users'],
    remediation: {
      summary: 'Remove the role. Give partners access through GDAP or a dedicated account instead.',
      steps: ['Confirm why the guest has the role.', 'Set up granular delegated admin privileges if this is a partner.', 'Remove the role from the guest.'],
      impact: 'The external administrator loses access until the replacement is in place.', effort: 'low',
    },
    references: [{ title: 'Introduction to granular delegated admin privileges', url: learn('partner-center/customers/gdap-introduction') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.8.2' }],
    evaluate({ data }) {
      const hits = privilegedUsers(data.roleAssignments, data.users).filter((a) => a.user.userType === 'Guest');
      const evidence = [{ dataset: 'roleAssignments' as const, label: 'Guests with a privileged role', value: hits.length }];
      if (!hits.length) return outcome('PASS', 'No guest holds a privileged role.', evidence);
      return outcome('FAIL', `${n(hits.length, 'guest holds', 'guests hold')} a privileged role.`, evidence, hits.map((a) => userRef(a.user, a.roles.join(', '))));
    },
  }),
  define({
    id: 'PA-007', title: 'Privileged accounts are in use', category: 'privileged-access', severity: 'high',
    description: 'Finds enabled privileged users without a sign-in inside the configured window.',
    rationale: 'A dormant administrator account is powerful and unwatched. Emergency access accounts are an expected exception that should be documented.',
    datasets: ['roleAssignments', 'users'],
    remediation: {
      summary: 'Remove the role from dormant administrators, and record emergency access accounts as accepted risk.',
      steps: ['Identify your emergency access accounts and accept the risk for them in Remediation.', 'Remove roles from the rest.', 'Disable accounts that have no other use.'],
      impact: 'The account loses its administrator rights.', effort: 'low',
    },
    references: [{ title: 'Manage emergency access accounts', url: learn('entra/identity/role-based-access-control/security-emergency-access') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-01' }, { framework: 'ISO-27001-2022', ref: 'A.8.2' }],
    evaluate({ data, now, settings }) {
      const admins = privilegedUsers(data.roleAssignments, data.users).filter((a) => a.user.accountEnabled);
      const stale = admins.filter((a) => isInactive(a.user, now, settings.inactiveUserDays));
      const evidence = [
        { dataset: 'roleAssignments' as const, label: 'Enabled privileged users', value: admins.length },
        { dataset: 'users' as const, label: `No sign-in for ${settings.inactiveUserDays} days`, value: stale.length },
      ];
      if (!stale.length) return outcome('PASS', 'Every privileged account has been used recently.', evidence);
      return outcome('FAIL', `${n(stale.length, 'privileged account is', 'privileged accounts are')} dormant.`, evidence, stale.map((a) => userRef(a.user, `${a.roles.join(', ')}. ${lastSeen(a.user, now)}`)));
    },
  }),
];
