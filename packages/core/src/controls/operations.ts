import type { DirectoryUser, EntityRef, Sku } from '../types';
import { daysSince, define, isInactive, learn, n, outcome, pct, userRef } from './helpers';

/** Product pairs where the first already includes the second. Based on service plans, not on price lists. */
export const OVERLAPS: { includes: string; redundant: string; reason: string }[] = [
  { includes: 'SPE_E5', redundant: 'SPE_E3', reason: 'Microsoft 365 E5 includes E3' },
  { includes: 'SPE_E5', redundant: 'EMSPREMIUM', reason: 'Microsoft 365 E5 includes EMS E5' },
  { includes: 'SPE_E3', redundant: 'EMS', reason: 'Microsoft 365 E3 includes EMS E3' },
  { includes: 'SPE_E3', redundant: 'ENTERPRISEPACK', reason: 'Microsoft 365 E3 includes Office 365 E3' },
  { includes: 'SPB', redundant: 'O365_BUSINESS_PREMIUM', reason: 'Business Premium includes Business Standard' },
  { includes: 'SPB', redundant: 'AAD_PREMIUM', reason: 'Business Premium includes Entra ID P1' },
];
export const SKU_NAMES: Record<string, string> = {
  SPE_E3: 'Microsoft 365 E3', SPE_E5: 'Microsoft 365 E5', SPB: 'Microsoft 365 Business Premium',
  O365_BUSINESS_PREMIUM: 'Microsoft 365 Business Standard', O365_BUSINESS_ESSENTIALS: 'Microsoft 365 Business Basic',
  ENTERPRISEPACK: 'Office 365 E3', EMS: 'Enterprise Mobility + Security E3', EMSPREMIUM: 'Enterprise Mobility + Security E5',
  AAD_PREMIUM: 'Entra ID P1', AAD_PREMIUM_P2: 'Entra ID P2', Microsoft_365_Copilot: 'Microsoft 365 Copilot',
  PROJECTPROFESSIONAL: 'Project Plan 3', VISIOCLIENT: 'Visio Plan 2', POWER_BI_PRO: 'Power BI Pro', SPE_F1: 'Microsoft 365 F3',
  EXCHANGESTANDARD: 'Exchange Online (Plan 1)', FLOW_FREE: 'Power Automate Free', POWER_BI_STANDARD: 'Microsoft Fabric (Free)', MCOEV: 'Teams Phone Standard', POWERAPPS_VIRAL: 'Power Apps Plan 2 Trial', SMB_APPS: 'Business Apps (free)',
};
export const skuName = (part: string) => SKU_NAMES[part] ?? part;
/** Free and trial-like products are left out of waste calculations. */
export const isFreeSku = (s: Sku) => /FREE|VIRAL|TRIAL|_DEV$|FLOW_FREE|POWER_BI_STANDARD|^SMB_APPS$/i.test(s.skuPartNumber) || s.enabled >= 10_000;

export function overlappingLicences(users: DirectoryUser[], skus: Sku[]) {
  const part = new Map(skus.map((s) => [s.skuId, s.skuPartNumber]));
  return users.flatMap((user) => {
    const parts = new Set(user.assignedSkuIds.map((id) => part.get(id)));
    return OVERLAPS.filter((o) => parts.has(o.includes) && parts.has(o.redundant)).map((o) => ({ user, ...o }));
  });
}
export const licensedButUnused = (users: DirectoryUser[], now: Date, days: number) =>
  users.filter((u) => u.assignedSkuIds.length > 0 && (!u.accountEnabled || isInactive(u, now, days)));

const cost = [{ framework: 'NIST-CSF-2.0' as const, ref: 'ID.AM-08' }];
const billing = { title: 'Understand subscriptions and licences', url: learn('microsoft-365/commerce/licenses/subscriptions-and-licenses') };

export const operationsControls = [
  define({
    id: 'DG-001', title: 'Groups and sites carry a sensitivity label', category: 'data-governance', severity: 'medium', copilot: 'protection',
    description: 'Measures how many Microsoft 365 groups have a sensitivity label. Labels on files are not checked.',
    rationale: 'A container label controls privacy, guest access and sharing, and tells people what kind of content belongs there.',
    datasets: ['groups'],
    remediation: {
      summary: 'Publish container labels and apply them, starting with groups that hold sensitive data.',
      steps: ['Turn on sensitivity labels for groups and sites.', 'Create a small set of labels.', 'Label existing groups.', 'Require a label when new groups are created.'],
      impact: 'A label can change privacy and guest settings on the group.', effort: 'high',
    },
    references: [{ title: 'Use sensitivity labels with teams, groups and sites', url: learn('purview/sensitivity-labels-teams-groups-sites') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'ID.AM-07' }, { framework: 'ISO-27001-2022', ref: 'A.5.13' }, { framework: 'GDPR', ref: 'Art. 25' }],
    evaluate({ data }) {
      const no = data.groups.filter((g) => !g.sensitivityLabel);
      const cover = pct(data.groups.length - no.length, data.groups.length);
      const evidence = [
        { dataset: 'groups' as const, label: 'Groups', value: data.groups.length },
        { dataset: 'groups' as const, label: 'Labelled', value: `${data.groups.length - no.length} (${cover}%)` },
      ];
      if (!data.groups.length) return outcome('NOT_APPLICABLE', 'The tenant has no Microsoft 365 groups.', evidence);
      if (!no.length) return outcome('PASS', 'Every group has a sensitivity label.', evidence);
      return outcome(cover >= 80 ? 'WARNING' : 'FAIL', `${n(no.length, 'group has', 'groups have')} no sensitivity label. Coverage is ${cover}%.`, evidence, no.map((g) => ({ type: 'group', id: g.id, name: g.displayName, detail: 'No label' })));
    },
  }),
  define({
    id: 'DG-002', title: 'Groups with guests are labelled', category: 'data-governance', severity: 'medium', copilot: 'protection',
    description: 'Finds groups that have guest members but no sensitivity label.',
    rationale: 'These groups are open to outsiders without a recorded decision about what they may contain.',
    datasets: ['groups'],
    remediation: {
      summary: 'Label these groups first, and remove guests where the content does not allow them.',
      steps: ['Review the content of each group with its owner.', 'Apply a label that matches.', 'Remove guests if the label does not allow them.'],
      impact: 'Guests may lose access.', effort: 'medium',
    },
    references: [{ title: 'Use sensitivity labels with teams, groups and sites', url: learn('purview/sensitivity-labels-teams-groups-sites') }],
    frameworks: [{ framework: 'ISO-27001-2022', ref: 'A.5.12' }, { framework: 'NIST-CSF-2.0', ref: 'ID.AM-07' }, { framework: 'GDPR', ref: 'Art. 5(1)(f)' }],
    evaluate({ data }) {
      const g = data.groups.filter((x) => x.guestIds.length > 0), hits = g.filter((x) => !x.sensitivityLabel);
      const evidence = [
        { dataset: 'groups' as const, label: 'Groups with guests', value: g.length },
        { dataset: 'groups' as const, label: 'Without label', value: hits.length },
      ];
      if (!g.length) return outcome('NOT_APPLICABLE', 'No group has guests.', evidence);
      if (!hits.length) return outcome('PASS', 'Every group with guests is labelled.', evidence);
      return outcome('FAIL', `${n(hits.length, 'group with guests has', 'groups with guests have')} no label.`, evidence, hits.map((x) => ({ type: 'group', id: x.id, name: x.displayName, detail: n(x.guestIds.length, 'guest') })));
    },
  }),
  define({
    id: 'LI-001', title: 'Purchased licences are assigned', category: 'licensing', severity: 'low',
    description: 'Finds paid subscriptions where more than 5% and at least two licences are unassigned.',
    rationale: 'Unassigned licences cost money every month.',
    datasets: ['skus'],
    remediation: {
      summary: 'Lower the quantity at the next renewal.',
      steps: ['Check planned hires.', 'Reduce the quantity in the admin center or through your partner.'],
      impact: 'None, as long as you keep a small buffer.', effort: 'low',
    },
    references: [billing], frameworks: cost,
    evaluate({ data }) {
      const paid = data.skus.filter((s) => !isFreeSku(s) && s.enabled > 0);
      const hits = paid.filter((s) => s.enabled - s.consumed >= 2 && (s.enabled - s.consumed) / s.enabled > 0.05);
      const evidence = [
        { dataset: 'skus' as const, label: 'Paid licences', value: paid.reduce((t, s) => t + s.enabled, 0) },
        { dataset: 'skus' as const, label: 'Unassigned', value: paid.reduce((t, s) => t + Math.max(0, s.enabled - s.consumed), 0) },
      ];
      if (!hits.length) return outcome('PASS', 'Few or no licences are unassigned.', evidence);
      return outcome('WARNING', `${n(hits.length, 'subscription has', 'subscriptions have')} unused licences.`, evidence, hits.map((s) => ({ type: 'sku', id: s.skuId, name: skuName(s.skuPartNumber), detail: `${s.enabled - s.consumed} of ${s.enabled} unassigned` })));
    },
  }),
  define({
    id: 'LI-002', title: 'Licences are not held by unused accounts', category: 'licensing', severity: 'low',
    description: 'Finds licences assigned to disabled accounts or to accounts without a recent sign-in.',
    rationale: 'These licences can usually be reused. Check for shared mailboxes, litigation hold and service accounts first.',
    datasets: ['users'],
    remediation: {
      summary: 'Reclaim licences after checking why the account exists.',
      steps: ['Check whether the mailbox must be kept.', 'Convert to a shared mailbox where suitable.', 'Remove the licence.'],
      impact: 'Mailbox and OneDrive content is deleted after a grace period when the licence is removed.', effort: 'medium',
    },
    references: [billing], frameworks: cost,
    evaluate({ data, now, settings }) {
      const licensed = data.users.filter((u) => u.assignedSkuIds.length);
      const hits = licensedButUnused(data.users, now, settings.inactiveUserDays);
      const evidence = [
        { dataset: 'users' as const, label: 'Licensed accounts', value: licensed.length },
        { dataset: 'users' as const, label: 'Disabled or inactive', value: hits.length },
      ];
      if (!hits.length) return outcome('PASS', 'No unused account holds a licence.', evidence);
      return outcome('WARNING', `${n(hits.length, 'unused account holds', 'unused accounts hold')} licences.`, evidence, hits.map((u) => userRef(u, u.accountEnabled ? 'Inactive' : 'Disabled')));
    },
  }),
  define({
    id: 'LI-003', title: 'Users do not have overlapping licences', category: 'licensing', severity: 'low',
    description: 'Finds users who hold a product that is already included in another one they have.',
    rationale: 'The second licence adds cost and nothing else.',
    datasets: ['users', 'skus'],
    remediation: {
      summary: 'Remove the redundant licence.',
      steps: ['Confirm which service plans are in use.', 'Remove the smaller licence from the user or the licensing group.', 'Lower the quantity at renewal.'],
      impact: 'None if the larger licence covers the same services.', effort: 'low',
    },
    references: [billing], frameworks: cost,
    evaluate({ data }) {
      const hits = overlappingLicences(data.users, data.skus);
      const evidence = [{ dataset: 'users' as const, label: 'Overlapping assignments', value: hits.length }];
      if (!hits.length) return outcome('PASS', 'No overlapping licences were found.', evidence);
      return outcome('WARNING', `${n(hits.length, 'redundant licence is', 'redundant licences are')} assigned.`, evidence, hits.map((h) => userRef(h.user, h.reason)));
    },
  }),
  define({
    id: 'LI-004', title: 'Copilot licences go to active users', category: 'licensing', severity: 'low', copilot: 'licensing',
    description: 'Checks that Microsoft 365 Copilot licences are assigned, and assigned to enabled and active accounts.',
    rationale: 'Copilot is one of the more expensive add-ons, and an unused licence gives no value.',
    datasets: ['skus', 'users'],
    remediation: {
      summary: 'Move unused Copilot licences to people who will use them.',
      steps: ['Review the Copilot usage report.', 'Reassign licences from inactive accounts.', 'Offer training to the new users.'],
      impact: 'The previous holder loses Copilot in Microsoft 365 apps.', effort: 'low',
    },
    references: [{ title: 'Microsoft 365 Copilot licensing', url: learn('copilot/microsoft-365/microsoft-365-copilot-licensing') }], frameworks: cost,
    evaluate({ data, now, settings }) {
      const sku = data.skus.find((s) => /copilot/i.test(s.skuPartNumber) && !isFreeSku(s) && s.enabled > 0);
      if (!sku) return outcome('NOT_APPLICABLE', 'The tenant has no Microsoft 365 Copilot licences.', [{ dataset: 'skus', label: 'Copilot licences', value: 0 }]);
      const holders = data.users.filter((u) => u.assignedSkuIds.includes(sku.skuId));
      const idle = licensedButUnused(holders, now, settings.inactiveUserDays);
      const free = Math.max(0, sku.enabled - sku.consumed);
      const evidence = [
        { dataset: 'skus' as const, label: 'Copilot licences', value: sku.enabled },
        { dataset: 'skus' as const, label: 'Unassigned', value: free },
        { dataset: 'users' as const, label: 'Held by unused accounts', value: idle.length },
      ];
      if (!idle.length && !free) return outcome('PASS', 'Every Copilot licence is assigned to an active user.', evidence);
      return outcome('WARNING', `${n(idle.length + free, 'Copilot licence is', 'Copilot licences are')} not in use.`, evidence, idle.map((u) => userRef(u)));
    },
  }),
  define({
    id: 'MO-001', title: 'Secure Score is at or above comparable tenants', category: 'monitoring', severity: 'low',
    description: 'Compares the latest Microsoft Secure Score with the average Microsoft reports for comparable tenants.',
    rationale: 'Secure Score covers more products than Lantern and is a useful second opinion.',
    datasets: ['secureScore'],
    remediation: {
      summary: 'Work through the improvement actions in Microsoft Defender.',
      steps: ['Open Secure Score in the Defender portal.', 'Sort actions by score impact.', 'Plan the ones that fit your organisation.'],
      impact: 'Depends on the action.', effort: 'medium',
    },
    references: [{ title: 'Microsoft Secure Score', url: learn('defender-xdr/microsoft-secure-score') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'ID.IM-01' }, { framework: 'ISO-27001-2022', ref: 'A.8.9' }],
    evaluate({ data, now }) {
      const s = [...data.secureScore].sort((a, b) => b.date.localeCompare(a.date))[0];
      if (!s || !s.maxScore) return outcome('NOT_APPLICABLE', 'Microsoft has not calculated a Secure Score for this tenant.', []);
      const value = pct(s.currentScore, s.maxScore);
      const evidence = [
        { dataset: 'secureScore' as const, label: 'Secure Score', value: `${value}% (${Math.round(s.currentScore)} of ${Math.round(s.maxScore)})` },
        { dataset: 'secureScore' as const, label: 'Comparable tenants', value: s.comparativeAverage === null ? 'Not available' : `${Math.round(s.comparativeAverage)}%` },
        { dataset: 'secureScore' as const, label: 'Score age in days', value: daysSince(s.date, now) ?? 0 },
      ];
      if (s.comparativeAverage === null) return outcome('NOT_APPLICABLE', `Secure Score is ${value}%, but there is no average to compare with.`, evidence);
      return value >= s.comparativeAverage ? outcome('PASS', `Secure Score is ${value}%, at or above comparable tenants.`, evidence) : outcome('WARNING', `Secure Score is ${value}%, below the ${Math.round(s.comparativeAverage)}% average.`, evidence);
    },
  }),
  define({
    id: 'MO-002', title: 'High severity alerts are handled', category: 'monitoring', severity: 'high',
    description: 'Finds Microsoft security alerts with high severity that are not resolved.',
    rationale: 'An open high severity alert may be an attack in progress.',
    datasets: ['alerts'],
    remediation: {
      summary: 'Triage each alert in the Defender portal.',
      steps: ['Assign the alert.', 'Investigate the related incident.', 'Classify and resolve it.'],
      impact: 'None.', effort: 'medium',
    },
    references: [{ title: 'Investigate alerts in Microsoft Defender XDR', url: learn('defender-xdr/investigate-alerts') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'RS.MA-02' }, { framework: 'ISO-27001-2022', ref: 'A.5.25' }],
    evaluate({ data, now }) {
      const open = data.alerts.filter((a) => a.severity === 'high' && a.status !== 'resolved');
      const evidence = [
        { dataset: 'alerts' as const, label: 'Alerts collected', value: data.alerts.length },
        { dataset: 'alerts' as const, label: 'Open with high severity', value: open.length },
      ];
      if (!open.length) return outcome('PASS', 'No high severity alert is open.', evidence);
      return outcome('FAIL', `${n(open.length, 'high severity alert is', 'high severity alerts are')} open.`, evidence, open.map((a): EntityRef => ({ type: 'alert', id: a.id, name: a.title, detail: `${a.source}, ${daysSince(a.createdDateTime, now)} days old` })));
    },
  }),
];
