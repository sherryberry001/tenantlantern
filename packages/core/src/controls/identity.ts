import { daysSince, define, isInactive, lastSeen, learn, n, outcome, pct, userRef } from './helpers';

const PHONE_LABEL: Record<string, string> = { mobilePhone: 'Mobile phone', alternateMobilePhone: 'Second mobile phone', officePhone: 'Office phone', sms: 'Text message', voice: 'Voice call', email: 'E-mail', password: 'Password', securityQuestion: 'Security questions' };
export const identityControls = [
  define({
    id: 'ID-001', title: 'All members are registered for MFA', category: 'identity', severity: 'high', copilot: 'identity',
    description: 'Checks that every enabled member account in the registration report has an MFA method registered.',
    rationale: 'An account without a registered method can be taken over with a password alone, and an attacker may register their own method first.',
    datasets: ['mfaRegistration', 'users'],
    remediation: {
      summary: 'Get every member to register, starting with the accounts listed here.',
      steps: ['Review the listed accounts and disable any that are no longer needed.', 'Run a registration campaign, or send each user to aka.ms/mfasetup.', 'Use Temporary Access Pass for users who cannot sign in to register.', 'Require MFA through Conditional Access once coverage is high.'],
      impact: 'Users see a registration prompt at their next sign-in.', effort: 'medium',
    },
    references: [{ title: 'Plan a Microsoft Entra multifactor authentication deployment', url: learn('entra/identity/authentication/howto-mfa-getstarted') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.5' }, { framework: 'GDPR', ref: 'Art. 32' }],
    evaluate({ data }) {
      const users = new Map(data.users.map((u) => [u.id, u]));
      const members = data.mfaRegistration.filter((m) => users.get(m.id)?.userType === 'Member' && users.get(m.id)?.accountEnabled);
      const missing = members.filter((m) => !m.isMfaRegistered);
      const cover = pct(members.length - missing.length, members.length);
      const evidence = [
        { dataset: 'mfaRegistration' as const, label: 'Members in report', value: members.length },
        { dataset: 'mfaRegistration' as const, label: 'Registered for MFA', value: `${members.length - missing.length} (${cover}%)` },
      ];
      if (!members.length) return outcome('NOT_APPLICABLE', 'No enabled member accounts are in the report.', evidence);
      const affected = missing.map((m) => userRef(users.get(m.id)!));
      if (!missing.length) return outcome('PASS', `All ${members.length} members are registered for MFA.`, evidence);
      return outcome(cover >= 98 ? 'WARNING' : 'FAIL', `${n(missing.length, 'member has', 'members have')} no MFA method. Coverage is ${cover}%.`, evidence, affected);
    },
  }),
  define({
    id: 'ID-002', title: 'Inactive member accounts are disabled', category: 'identity', severity: 'medium', copilot: 'identity',
    description: 'Finds enabled member accounts without a sign-in inside the configured window.',
    rationale: 'Nobody notices when a forgotten account is abused, and it keeps its group memberships and licences.',
    datasets: ['users'],
    remediation: {
      summary: 'Confirm with the owner, then disable the account and reclaim its licences.',
      steps: ['Check whether each account is a shared mailbox, service account or emergency access account.', 'Ask the manager to confirm that the person has left or does not need the account.', 'Disable the account and revoke its sessions.', 'Delete it after your retention period.'],
      impact: 'The user can no longer sign in. Service accounts can stop working if disabled without checking.', effort: 'medium',
    },
    references: [{ title: 'Manage inactive user accounts', url: learn('entra/identity/monitoring-health/howto-manage-inactive-user-accounts') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-01' }, { framework: 'ISO-27001-2022', ref: 'A.5.16' }, { framework: 'ISO-27001-2022', ref: 'A.5.18' }],
    evaluate({ data, now, settings }) {
      const members = data.users.filter((u) => u.userType === 'Member' && u.accountEnabled);
      const stale = members.filter((u) => isInactive(u, now, settings.inactiveUserDays));
      const evidence = [
        { dataset: 'users' as const, label: 'Enabled members', value: members.length },
        { dataset: 'users' as const, label: `No sign-in for ${settings.inactiveUserDays} days`, value: stale.length },
      ];
      if (!stale.length) return outcome('PASS', 'No enabled member account is inactive.', evidence);
      return outcome('FAIL', `${n(stale.length, 'enabled member account has', 'enabled member accounts have')} not signed in for ${settings.inactiveUserDays} days.`, evidence, stale.map((u) => userRef(u, lastSeen(u, now))));
    },
  }),
  define({
    id: 'ID-003', title: 'Inactive guest accounts are removed', category: 'identity', severity: 'medium', copilot: 'external',
    description: 'Finds enabled guests without a sign-in inside the configured window.',
    rationale: 'Guests keep access to teams and sites long after a project ends, and you do not control how their home account is protected.',
    datasets: ['users'],
    remediation: {
      summary: 'Remove guests who no longer need access.',
      steps: ['Ask the owners of the groups each guest belongs to.', 'Remove the guest or block sign-in.', 'Set up recurring access reviews for guests if you have the licence.'],
      impact: 'Removed guests lose access to shared teams, sites and files.', effort: 'low',
    },
    references: [{ title: 'Manage guest access with access reviews', url: learn('entra/id-governance/manage-guest-access-with-access-reviews') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.5.18' }, { framework: 'GDPR', ref: 'Art. 5(1)(f)' }],
    evaluate({ data, now, settings }) {
      const guests = data.users.filter((u) => u.userType === 'Guest' && u.accountEnabled);
      const stale = guests.filter((u) => u.externalUserState !== 'PendingAcceptance' && isInactive(u, now, settings.inactiveUserDays));
      const evidence = [
        { dataset: 'users' as const, label: 'Enabled guests', value: guests.length },
        { dataset: 'users' as const, label: `No sign-in for ${settings.inactiveUserDays} days`, value: stale.length },
      ];
      if (!guests.length) return outcome('NOT_APPLICABLE', 'The tenant has no enabled guests.', evidence);
      if (!stale.length) return outcome('PASS', 'No guest account is inactive.', evidence);
      return outcome('FAIL', `${n(stale.length, 'guest has', 'guests have')} not signed in for ${settings.inactiveUserDays} days.`, evidence, stale.map((u) => userRef(u, lastSeen(u, now))));
    },
  }),
  define({
    id: 'ID-004', title: 'Risky users are investigated', category: 'identity', severity: 'high', copilot: 'identity',
    description: 'Looks for users that Microsoft Entra ID Protection currently rates at medium or high risk.',
    rationale: 'These accounts show signs of compromise and stay at risk until someone acts.',
    datasets: ['riskyUsers'],
    remediation: {
      summary: 'Investigate each user, then remediate or dismiss the risk.',
      steps: ['Open the user in ID Protection and review the risk detections.', 'If compromise is possible, revoke sessions and reset the password.', 'Check for new MFA methods, inbox rules and consented apps.', 'Dismiss the risk only when the activity is confirmed as legitimate.'],
      impact: 'Affected users must sign in again and may have to change password.', effort: 'medium',
    },
    references: [{ title: 'Remediate risks and unblock users', url: learn('entra/id-protection/howto-identity-protection-remediate-unblock') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'DE.CM-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.16' }],
    evaluate({ data }) {
      const open = data.riskyUsers.filter((r) => ['atRisk', 'confirmedCompromised'].includes(r.riskState) && ['medium', 'high'].includes(r.riskLevel));
      const evidence = [
        { dataset: 'riskyUsers' as const, label: 'High risk', value: open.filter((r) => r.riskLevel === 'high').length },
        { dataset: 'riskyUsers' as const, label: 'Medium risk', value: open.filter((r) => r.riskLevel === 'medium').length },
      ];
      if (!open.length) return outcome('PASS', 'No user is currently at medium or high risk.', evidence);
      return outcome('FAIL', `${n(open.length, 'user is', 'users are')} at medium or high risk.`, evidence,
        open.map((r) => ({ type: 'user', id: r.id, name: r.userPrincipalName, detail: `${r.riskLevel} risk` })));
    },
  }),
  define({
    id: 'ID-005', title: 'Members do not rely on phone-based MFA only', category: 'identity', severity: 'medium',
    description: 'Finds members whose only registered MFA methods are phone numbers.',
    rationale: 'Text messages and calls can be intercepted or redirected through SIM swapping.',
    datasets: ['mfaRegistration', 'users'],
    remediation: {
      summary: 'Move these users to Microsoft Authenticator, a passkey or a FIDO2 key.',
      steps: ['Enable stronger methods in the authentication methods policy.', 'Run a registration campaign for Authenticator.', 'Turn off SMS and voice once the users have moved.'],
      impact: 'Users need a phone app or a security key.', effort: 'medium',
    },
    references: [{ title: 'Authentication methods in Microsoft Entra ID', url: learn('entra/identity/authentication/concept-authentication-methods') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.5' }],
    evaluate({ data }) {
      const users = new Map(data.users.map((u) => [u.id, u]));
      const reg = data.mfaRegistration.filter((m) => m.isMfaRegistered && users.get(m.id)?.userType === 'Member');
      const phone = new Set(['mobilePhone', 'alternateMobilePhone', 'officePhone', 'sms', 'voice']);
      const ignored = new Set(['email', 'password', 'securityQuestion']);
      const weak = reg.filter((m) => { const s = m.methods.filter((x) => !ignored.has(x)); return s.length > 0 && s.every((x) => phone.has(x)); });
      const evidence = [
        { dataset: 'mfaRegistration' as const, label: 'Members registered for MFA', value: reg.length },
        { dataset: 'mfaRegistration' as const, label: 'Phone methods only', value: weak.length },
      ];
      if (!reg.length) return outcome('NOT_APPLICABLE', 'No member is registered for MFA.', evidence);
      if (!weak.length) return outcome('PASS', 'Every registered member has a method stronger than phone.', evidence);
      return outcome(pct(weak.length, reg.length) <= 5 ? 'WARNING' : 'FAIL', `${n(weak.length, 'member relies', 'members rely')} on phone-based MFA only.`, evidence, weak.map((m) => userRef(users.get(m.id)!, m.methods.map((x) => PHONE_LABEL[x] ?? x).join(', '))));
    },
  }),
  define({
    id: 'ID-006', title: 'Guest invitations are restricted', category: 'identity', severity: 'medium', copilot: 'external',
    description: 'Checks who is allowed to invite guests to the directory.',
    rationale: 'If anyone can invite guests, external access grows without an owner or a decision.',
    datasets: ['authorizationPolicy'],
    remediation: {
      summary: 'Allow only administrators and users with the Guest Inviter role to invite guests.',
      steps: ['Decide who should be able to invite guests and give them the Guest Inviter role.', 'Change the guest invite setting in External collaboration settings.', 'Tell team owners how to request a guest.'],
      impact: 'Members can no longer invite new guests themselves. Existing guests are not affected.', effort: 'low',
    },
    references: [{ title: 'Configure external collaboration settings', url: learn('entra/external-id/external-collaboration-settings-configure') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.5.15' }],
    evaluate({ data }) {
      const v = data.authorizationPolicy.allowInvitesFrom;
      const evidence = [{ dataset: 'authorizationPolicy' as const, label: 'allowInvitesFrom', value: v }];
      if (v === 'none' || v === 'adminsAndGuestInviters') return outcome('PASS', 'Only administrators and guest inviters can invite guests.', evidence);
      if (v === 'adminsGuestInvitersAndAllMembers') return outcome('WARNING', 'Every member can invite guests.', evidence);
      return outcome('FAIL', 'Everyone, including guests, can invite guests.', evidence);
    },
  }),
  define({
    id: 'ID-007', title: 'Guests have limited directory access', category: 'identity', severity: 'medium', copilot: 'external',
    description: 'Checks which directory permissions guests receive by default.',
    rationale: 'A guest who can list users and groups can map the organisation for later attacks.',
    datasets: ['authorizationPolicy'],
    remediation: {
      summary: 'Restrict guests to the properties of their own directory objects.',
      steps: ['Open External collaboration settings in the Entra admin center.', 'Choose the most restrictive guest user access option.', 'Test the apps your guests use.'],
      impact: 'Guests can no longer look up other users or group memberships. Some apps depend on that.', effort: 'low',
    },
    references: [{ title: 'Restrict guest access permissions', url: learn('entra/identity/users/users-restrict-guest-permissions') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022', ref: 'A.8.3' }],
    evaluate({ data }) {
      const id = data.authorizationPolicy.guestUserRoleId.toLowerCase();
      const names: Record<string, string> = {
        'a0b1b346-4d3e-4e8b-98f8-753987be4970': 'Same access as members',
        '10dae51f-b6af-4016-8d66-8c2a99b929b3': 'Limited access (default)',
        '2af84b1e-32c8-42b7-82bc-daa82404023b': 'Restricted to own objects',
      };
      const evidence = [{ dataset: 'authorizationPolicy' as const, label: 'Guest access level', value: names[id] ?? id }];
      if (id.startsWith('2af84b1e')) return outcome('PASS', 'Guests can only see their own directory objects.', evidence);
      if (id.startsWith('a0b1b346')) return outcome('FAIL', 'Guests have the same directory access as members.', evidence);
      return outcome('WARNING', 'Guests have limited access but can still see some directory data.', evidence);
    },
  }),
  define({
    id: 'ID-008', title: 'Old guest invitations are cleaned up', category: 'identity', severity: 'low', copilot: 'external',
    description: 'Finds guest invitations that were never accepted within 30 days.',
    rationale: 'An open invitation can still be redeemed, long after anyone remembers why it was sent.',
    datasets: ['users'],
    remediation: {
      summary: 'Delete guests who never accepted their invitation.',
      steps: ['Review the list with the people who sent the invitations.', 'Delete the guest objects. Invite again if needed.'],
      impact: 'The invitation link stops working.', effort: 'low',
    },
    references: [{ title: 'Properties of a B2B collaboration user', url: learn('entra/external-id/user-properties') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-01' }, { framework: 'ISO-27001-2022', ref: 'A.5.16' }],
    evaluate({ data, now }) {
      const pending = data.users.filter((u) => u.userType === 'Guest' && u.externalUserState === 'PendingAcceptance');
      const old = pending.filter((u) => (daysSince(u.createdDateTime, now) ?? 0) > 30);
      const evidence = [
        { dataset: 'users' as const, label: 'Pending invitations', value: pending.length },
        { dataset: 'users' as const, label: 'Older than 30 days', value: old.length },
      ];
      if (!old.length) return outcome('PASS', 'No guest invitation has been open for more than 30 days.', evidence);
      return outcome('FAIL', `${n(old.length, 'guest invitation has', 'guest invitations have')} been open for more than 30 days.`, evidence, old.map((u) => userRef(u, `Invited ${daysSince(u.createdDateTime, now)} days ago`)));
    },
  }),
];
