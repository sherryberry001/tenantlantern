import { coversAllUsers, define, GLOBAL_ADMIN, isBaseline, learn, n, outcome, policyRef, requiresMfa } from './helpers';

const plan = { title: 'Plan a Conditional Access deployment', url: learn('entra/identity/conditional-access/plan-conditional-access') };
const nist = { framework: 'NIST-CSF-2.0' as const, ref: 'PR.AA-03' };
const iso = { framework: 'ISO-27001-2022' as const, ref: 'A.8.5' };
const exclusions = (p: { excludeUsers: string[]; excludeGroups: string[] }) => p.excludeUsers.length + p.excludeGroups.length;

export const conditionalAccessControls = [
  define({
    id: 'CA-001', title: 'MFA is required for all users', category: 'conditional-access', severity: 'critical', copilot: 'identity',
    description: 'Looks for an enabled policy that requires MFA for all users and all resources, or for security defaults.',
    rationale: 'Registration alone does not protect anyone. MFA has to be enforced at sign-in.',
    datasets: ['caPolicies', 'securityDefaults'],
    remediation: {
      summary: 'Create a policy that requires MFA for all users and all resources.',
      steps: ['Exclude your emergency access accounts.', 'Create the policy in report-only mode.', 'Review the sign-in log for a week.', 'Turn the policy on.'],
      impact: 'All users get MFA prompts. Service accounts that sign in with a password stop working.', effort: 'medium',
    },
    references: [{ title: 'Require MFA for all users', url: learn('entra/identity/conditional-access/policy-all-users-mfa-strength') }, plan],
    frameworks: [nist, iso, { framework: 'GDPR', ref: 'Art. 32' }],
    evaluate({ data }) {
      const defaults = data.securityDefaults.isEnabled;
      const full = data.caPolicies.filter((p) => coversAllUsers(p) && isBaseline(p) && requiresMfa(p));
      const on = full.filter((p) => p.state === 'enabled');
      const report = full.filter((p) => p.state === 'enabledForReportingButNotEnforced');
      const evidence = [
        { dataset: 'securityDefaults' as const, label: 'Security defaults', value: defaults ? 'On' : 'Off' },
        { dataset: 'caPolicies' as const, label: 'Enforced policies that require MFA for everyone', value: on.length },
        { dataset: 'caPolicies' as const, label: 'Same, in report-only mode', value: report.length },
      ];
      if (on.length) return outcome('PASS', `"${on[0]!.displayName}" requires MFA for all users.`, [...evidence, { dataset: 'caPolicies', label: 'Excluded users and groups', value: exclusions(on[0]!) }]);
      if (defaults) return outcome('PASS', 'Security defaults are on.', evidence);
      if (report.length) return outcome('FAIL', 'A policy exists but only in report-only mode, so MFA is not enforced.', evidence, report.map((p) => policyRef(p, 'Report-only')));
      return outcome('FAIL', 'No enforced policy requires MFA for all users.', evidence);
    },
  }),
  define({
    id: 'CA-002', title: 'Legacy authentication is blocked', category: 'conditional-access', severity: 'high', copilot: 'identity',
    description: 'Looks for an enabled policy that blocks Exchange ActiveSync and other legacy clients for all users.',
    rationale: 'Legacy protocols cannot do MFA, so password spraying works against them.',
    datasets: ['caPolicies', 'securityDefaults'],
    remediation: {
      summary: 'Block legacy authentication for all users.',
      steps: ['Filter the sign-in log on legacy client apps to find current use.', 'Move those clients to modern authentication.', 'Create a block policy in report-only mode.', 'Turn it on.'],
      impact: 'Old mail clients, scanners and scripts that use basic authentication stop working.', effort: 'medium',
    },
    references: [{ title: 'Block legacy authentication', url: learn('entra/identity/conditional-access/policy-block-legacy-authentication') }],
    frameworks: [nist, iso],
    evaluate({ data }) {
      const hits = data.caPolicies.filter((p) => p.state === 'enabled' && coversAllUsers(p) && p.includeApps.includes('All') && !p.narrowed && p.grantControls.includes('block') && p.clientAppTypes.includes('exchangeActiveSync') && p.clientAppTypes.includes('other'));
      const evidence = [
        { dataset: 'securityDefaults' as const, label: 'Security defaults', value: data.securityDefaults.isEnabled ? 'On' : 'Off' },
        { dataset: 'caPolicies' as const, label: 'Enforced block policies', value: hits.length },
      ];
      if (hits.length || data.securityDefaults.isEnabled) return outcome('PASS', 'Legacy authentication is blocked.', evidence);
      return outcome('FAIL', 'No enforced policy blocks legacy authentication.', evidence);
    },
  }),
  define({
    id: 'CA-003', title: 'MFA is required for administrators', category: 'conditional-access', severity: 'high',
    description: 'Looks for an enabled policy that requires MFA for Global Administrators, either by role or by covering all users.',
    rationale: 'A separate policy for administrators keeps protecting them if the general policy is changed.',
    datasets: ['caPolicies', 'securityDefaults'],
    remediation: {
      summary: 'Create a policy that requires strong authentication for administrator roles.',
      steps: ['Select the privileged directory roles.', 'Require the phishing-resistant authentication strength if administrators have keys, otherwise MFA.', 'Exclude emergency access accounts.', 'Test in report-only mode, then turn it on.'],
      impact: 'Administrators must use MFA at every new sign-in.', effort: 'low',
    },
    references: [{ title: 'Require phishing-resistant MFA for administrators', url: learn('entra/identity/conditional-access/policy-admin-phish-resistant-mfa') }],
    frameworks: [nist, { framework: 'ISO-27001-2022', ref: 'A.8.2' }],
    evaluate({ data }) {
      const base = data.caPolicies.filter((p) => p.state === 'enabled' && isBaseline(p) && requiresMfa(p));
      const role = base.filter((p) => p.includeRoles.includes(GLOBAL_ADMIN));
      const all = base.filter(coversAllUsers);
      const evidence = [
        { dataset: 'caPolicies' as const, label: 'Policies targeting administrator roles', value: role.length },
        { dataset: 'caPolicies' as const, label: 'Policies covering all users', value: all.length },
      ];
      if (role.length) return outcome('PASS', `"${role[0]!.displayName}" protects administrators.`, evidence);
      if (all.length || data.securityDefaults.isEnabled) return outcome('WARNING', 'Administrators are covered only by the general MFA requirement.', evidence);
      return outcome('FAIL', 'No enforced policy requires MFA for administrators.', evidence);
    },
  }),
  define({
    id: 'CA-004', title: 'Policies are not left in report-only mode', category: 'conditional-access', severity: 'low',
    description: 'Lists policies that only report and do not enforce.',
    rationale: 'Report-only is meant for testing. A forgotten policy looks like protection but does nothing.',
    datasets: ['caPolicies'],
    remediation: {
      summary: 'Turn each policy on, or delete it.',
      steps: ['Review the report-only results in the sign-in log.', 'Fix the problems it reveals.', 'Enable or remove the policy.'],
      impact: 'Enabling a policy affects the users it targets.', effort: 'low',
    },
    references: [{ title: 'Conditional Access report-only mode', url: learn('entra/identity/conditional-access/concept-conditional-access-report-only') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.PS-01' }, { framework: 'ISO-27001-2022', ref: 'A.8.9' }],
    evaluate({ data }) {
      const hits = data.caPolicies.filter((p) => p.state === 'enabledForReportingButNotEnforced');
      const evidence = [
        { dataset: 'caPolicies' as const, label: 'Policies', value: data.caPolicies.length },
        { dataset: 'caPolicies' as const, label: 'Report-only', value: hits.length },
      ];
      if (!data.caPolicies.length) return outcome('NOT_APPLICABLE', 'The tenant has no Conditional Access policies.', evidence);
      if (!hits.length) return outcome('PASS', 'No policy is in report-only mode.', evidence);
      return outcome('WARNING', `${n(hits.length, 'policy is', 'policies are')} in report-only mode.`, evidence, hits.map((p) => policyRef(p, 'Report-only')));
    },
  }),
  define({
    id: 'CA-005', title: 'Device code flow is blocked', category: 'conditional-access', severity: 'medium',
    description: 'Looks for an enabled policy that blocks the device code authentication flow for all users.',
    rationale: 'Attackers trick users into typing a code that signs the attacker in, which gets past MFA.',
    datasets: ['caPolicies'],
    remediation: {
      summary: 'Block device code flow, with exceptions only for devices that need it.',
      steps: ['Check the sign-in log for legitimate device code use, such as meeting room devices.', 'Create a policy with the authentication flows condition and block access.', 'Exclude only the accounts that need it.'],
      impact: 'Command line tools and shared devices that use device code need another sign-in method.', effort: 'low',
    },
    references: [{ title: 'Block authentication flows with Conditional Access', url: learn('entra/identity/conditional-access/policy-block-authentication-flows') }],
    frameworks: [nist, iso],
    evaluate({ data }) {
      const hits = data.caPolicies.filter((p) => p.state === 'enabled' && coversAllUsers(p) && p.includeApps.includes('All') && p.transferMethods.includes('deviceCodeFlow') && p.grantControls.includes('block'));
      const evidence = [{ dataset: 'caPolicies' as const, label: 'Enforced policies that block device code', value: hits.length }];
      return hits.length ? outcome('PASS', 'Device code flow is blocked.', evidence) : outcome('FAIL', 'No enforced policy blocks device code flow.', evidence);
    },
  }),
  define({
    id: 'CA-006', title: 'Policy exclusions are kept to a minimum', category: 'conditional-access', severity: 'medium',
    description: 'Finds enforced policies for all users that exclude any group, or more than three users.',
    rationale: 'Exclusions pile up over time. Every excluded account is outside the protection you think you have.',
    datasets: ['caPolicies'],
    remediation: {
      summary: 'Reduce exclusions to emergency access accounts.',
      steps: ['List who is excluded and why.', 'Fix the underlying problem for each account.', 'Remove the exclusion.', 'Review remaining exclusions every quarter.'],
      impact: 'Previously excluded users become subject to the policy.', effort: 'medium',
    },
    references: [plan],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.5.15' }],
    evaluate({ data }) {
      const wide = data.caPolicies.filter((p) => p.state === 'enabled' && coversAllUsers(p));
      const hits = wide.filter((p) => p.excludeGroups.length > 0 || p.excludeUsers.length > 3);
      const evidence = [
        { dataset: 'caPolicies' as const, label: 'Enforced policies for all users', value: wide.length },
        { dataset: 'caPolicies' as const, label: 'With wide exclusions', value: hits.length },
      ];
      if (!wide.length) return outcome('NOT_APPLICABLE', 'No enforced policy targets all users.', evidence);
      if (!hits.length) return outcome('PASS', 'Exclusions are limited.', evidence);
      return outcome('WARNING', `${n(hits.length, 'policy has', 'policies have')} exclusions that should be reviewed.`, evidence, hits.map((p) => policyRef(p, `${n(p.excludeUsers.length, 'user')} and ${n(p.excludeGroups.length, 'group')} excluded`)));
    },
  }),
  define({
    id: 'CA-007', title: 'Risky sign-ins require MFA', category: 'conditional-access', severity: 'medium', licence: 'Entra ID P2',
    description: 'Looks for an enabled policy that responds to medium and high sign-in risk.',
    rationale: 'Risk-based policies react when a sign-in looks wrong, even if the password is right.',
    datasets: ['caPolicies', 'skus'],
    remediation: {
      summary: 'Create a policy that requires MFA for medium and high sign-in risk.',
      steps: ['Select all users and all resources.', 'Set the sign-in risk condition to medium and high.', 'Require MFA and sign-in every time.', 'Test in report-only mode, then turn it on.'],
      impact: 'Users with unusual sign-ins get an extra prompt.', effort: 'low',
    },
    references: [{ title: 'Require MFA for elevated sign-in risk', url: learn('entra/identity/conditional-access/policy-risk-based-sign-in') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'DE.CM-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.16' }],
    evaluate({ data }) {
      const p2 = data.skus.some((s) => s.enabled > 0 && s.servicePlans.includes('AAD_PREMIUM_P2'));
      const hits = data.caPolicies.filter((p) => p.state === 'enabled' && coversAllUsers(p) && p.signInRiskLevels.includes('high') && p.signInRiskLevels.includes('medium') && (requiresMfa(p) || p.grantControls.includes('block')));
      const evidence = [
        { dataset: 'skus' as const, label: 'Entra ID P2 available', value: p2 },
        { dataset: 'caPolicies' as const, label: 'Enforced sign-in risk policies', value: hits.length },
      ];
      if (!p2) return outcome('NOT_APPLICABLE', 'The tenant has no Entra ID P2 licence.', evidence);
      return hits.length ? outcome('PASS', 'Risky sign-ins require MFA or are blocked.', evidence) : outcome('FAIL', 'No enforced policy responds to risky sign-ins.', evidence);
    },
  }),
];
