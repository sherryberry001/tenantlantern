import type { SharePointSettings } from '../types';
import { daysSince, define, learn, n, outcome, pct } from './helpers';

const sharingDocs = { title: 'Manage sharing settings for SharePoint and OneDrive', url: learn('sharepoint/turn-external-sharing-on-or-off') };
const share = [{ framework: 'NIST-CSF-2.0' as const, ref: 'PR.AA-05' }, { framework: 'ISO-27001-2022' as const, ref: 'A.5.14' }, { framework: 'GDPR' as const, ref: 'Art. 25' }];
const own = [{ framework: 'NIST-CSF-2.0' as const, ref: 'ID.AM-08' }, { framework: 'ISO-27001-2022' as const, ref: 'A.5.9' }];
export const SHARING_LABEL: Record<SharePointSettings['sharingCapability'], string> = {
  disabled: 'Only people in your organisation',
  existingExternalUserSharingOnly: 'Existing guests',
  externalUserSharingOnly: 'New and existing guests',
  externalUserAndGuestSharing: 'Anyone with the link',
};

export const sharepointControls = [
  define({
    id: 'SP-001', title: 'Anonymous sharing is turned off for the tenant', category: 'sharepoint', severity: 'high', copilot: 'oversharing',
    description: 'Checks the tenant-wide external sharing level for SharePoint and OneDrive. This is a tenant setting; single sites can be stricter.',
    rationale: 'An "Anyone" link works for whoever has it, without sign-in, and can be forwarded freely.',
    datasets: ['sharepointSettings'],
    remediation: {
      summary: 'Limit sharing to authenticated guests.',
      steps: ['Find business processes that rely on Anyone links.', 'Set an expiry for existing links.', 'Change the tenant level to "New and existing guests" or stricter.'],
      impact: 'Existing Anyone links stop working.', effort: 'medium',
    },
    references: [sharingDocs], frameworks: share,
    evaluate({ data }) {
      const v = data.sharepointSettings.sharingCapability;
      const evidence = [{ dataset: 'sharepointSettings' as const, label: 'Sharing level', value: SHARING_LABEL[v] ?? v }];
      return v === 'externalUserAndGuestSharing' ? outcome('FAIL', 'Users can create links that work for anyone without sign-in.', evidence) : outcome('PASS', 'Sharing requires sign-in.', evidence);
    },
  }),
  define({
    id: 'SP-002', title: 'Guests cannot reshare content', category: 'sharepoint', severity: 'medium', copilot: 'external',
    description: 'Checks whether external users can share items they do not own.',
    rationale: 'When guests can pass access on, the content owner no longer knows who has it.',
    datasets: ['sharepointSettings'],
    remediation: {
      summary: 'Turn off resharing by external users.',
      steps: ['Open Policies, Sharing in the SharePoint admin center.', 'Clear "Allow guests to share items they don\'t own".'],
      impact: 'Guests must ask an owner to share further.', effort: 'low',
    },
    references: [sharingDocs], frameworks: share,
    evaluate({ data }) {
      const s = data.sharepointSettings;
      const evidence = [{ dataset: 'sharepointSettings' as const, label: 'Resharing by guests', value: s.isResharingByExternalUsersEnabled }];
      if (s.sharingCapability === 'disabled') return outcome('NOT_APPLICABLE', 'External sharing is turned off.', evidence);
      return s.isResharingByExternalUsersEnabled ? outcome('FAIL', 'Guests can share content they do not own.', evidence) : outcome('PASS', 'Guests cannot reshare content.', evidence);
    },
  }),
  define({
    id: 'SP-003', title: 'External sharing is limited to known domains', category: 'sharepoint', severity: 'low', copilot: 'external',
    description: 'Checks whether an allow list or block list of domains is in use.',
    rationale: 'A domain list stops accidental sharing with private mail accounts and unknown organisations.',
    datasets: ['sharepointSettings'],
    remediation: {
      summary: 'Add an allow list with your partners, if your way of working permits it.',
      steps: ['Export the domains of current guests.', 'Agree on the list with the business.', 'Turn on the domain restriction.'],
      impact: 'Sharing with domains outside the list is refused.', effort: 'medium',
    },
    references: [{ title: 'Restrict sharing by domain', url: learn('sharepoint/restricted-domains-sharing') }], frameworks: share,
    evaluate({ data }) {
      const s = data.sharepointSettings;
      const evidence = [{ dataset: 'sharepointSettings' as const, label: 'Domain restriction', value: s.sharingDomainRestrictionMode }];
      if (s.sharingCapability === 'disabled') return outcome('NOT_APPLICABLE', 'External sharing is turned off.', evidence);
      return s.sharingDomainRestrictionMode === 'none' ? outcome('WARNING', 'Content can be shared with any external domain.', evidence) : outcome('PASS', 'External domains are restricted.', evidence);
    },
  }),
  define({
    id: 'SP-004', title: 'Legacy authentication is off in SharePoint', category: 'sharepoint', severity: 'high',
    description: 'Checks whether SharePoint accepts apps that do not use modern authentication.',
    rationale: 'These sign-ins cannot be protected by MFA.',
    datasets: ['sharepointSettings'],
    remediation: {
      summary: 'Block apps that do not use modern authentication.',
      steps: ['Look for old scripts and Office versions.', 'Open Policies, Access control in the SharePoint admin center.', 'Block access under "Apps that don\'t use modern authentication".'],
      impact: 'Old clients and scripts lose access.', effort: 'low',
    },
    references: [{ title: 'Control access from unmanaged devices', url: learn('sharepoint/control-access-from-unmanaged-devices') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.5' }],
    evaluate({ data }) {
      const on = data.sharepointSettings.isLegacyAuthProtocolsEnabled;
      const evidence = [{ dataset: 'sharepointSettings' as const, label: 'Legacy protocols', value: on ? 'Allowed' : 'Blocked' }];
      return on ? outcome('FAIL', 'SharePoint accepts legacy authentication.', evidence) : outcome('PASS', 'SharePoint blocks legacy authentication.', evidence);
    },
  }),
  define({
    id: 'SP-005', title: 'Inactive sites are reviewed', category: 'sharepoint', severity: 'low', copilot: 'governance',
    description: 'Finds sites that contain files but have had no activity inside the configured window.',
    rationale: 'Old content is rarely checked for permissions, and Copilot can use it as if it were current.',
    datasets: ['siteUsage'],
    remediation: {
      summary: 'Archive, delete or confirm each site with its owner.',
      steps: ['Ask the owner whether the site is still needed.', 'Archive or delete sites that are not.', 'Set up a site lifecycle policy.'],
      impact: 'Archived content is not available until it is reactivated.', effort: 'medium',
    },
    references: [{ title: 'Site lifecycle management', url: learn('sharepoint/site-lifecycle-management') }], frameworks: [...own, { framework: 'GDPR', ref: 'Art. 5(1)(e)' }],
    evaluate({ data, now, settings }) {
      const sites = data.siteUsage.filter((s) => s.fileCount > 0);
      const hits = sites.filter((s) => { const d = daysSince(s.lastActivity, now); return d === null || d >= settings.inactiveSiteDays; });
      const evidence = [
        { dataset: 'siteUsage' as const, label: 'Sites with content', value: sites.length },
        { dataset: 'siteUsage' as const, label: `No activity for ${settings.inactiveSiteDays} days`, value: hits.length },
      ];
      if (!sites.length) return outcome('NOT_APPLICABLE', 'No site contains files.', evidence);
      if (!hits.length) return outcome('PASS', 'Every site has recent activity.', evidence);
      return outcome(pct(hits.length, sites.length) <= 10 ? 'WARNING' : 'FAIL', `${n(hits.length, 'site has', 'sites have')} been inactive for ${settings.inactiveSiteDays} days.`, evidence, hits.map((s) => ({ type: 'site', id: s.id, name: s.name, detail: s.lastActivity ? `Last activity ${s.lastActivity.slice(0, 10)}` : 'No recorded activity' })));
    },
  }),
  define({
    id: 'SP-006', title: 'Every site has an owner', category: 'sharepoint', severity: 'medium', copilot: 'governance',
    description: 'Finds sites without an owner in the usage report.',
    rationale: 'Without an owner nobody answers for who has access.',
    datasets: ['siteUsage'],
    remediation: {
      summary: 'Assign two owners to each site, or archive it.',
      steps: ['Look at who has edited the site most recently.', 'Assign two owners.', 'Archive sites that nobody claims.'],
      impact: 'None for users.', effort: 'low',
    },
    references: [{ title: 'Manage site admins', url: learn('sharepoint/manage-site-collection-administrators') }], frameworks: own,
    evaluate({ data }) {
      const hits = data.siteUsage.filter((s) => !s.owner);
      const evidence = [
        { dataset: 'siteUsage' as const, label: 'Sites', value: data.siteUsage.length },
        { dataset: 'siteUsage' as const, label: 'Without owner', value: hits.length },
      ];
      if (!hits.length) return outcome('PASS', 'Every site has an owner.', evidence);
      return outcome('FAIL', `${n(hits.length, 'site has', 'sites have')} no owner.`, evidence, hits.map((s) => ({ type: 'site', id: s.id, name: s.name, detail: `${s.fileCount} files` })));
    },
  }),
  define({
    id: 'SP-007', title: 'Public groups are intentional', category: 'sharepoint', severity: 'medium', copilot: 'oversharing',
    description: 'Finds Microsoft 365 groups and teams with public visibility. Their sites are open to everyone in the organisation.',
    rationale: 'Every employee can reach the content of a public group, and so can Copilot on their behalf.',
    datasets: ['groups'],
    remediation: {
      summary: 'Make groups private unless they are meant for the whole organisation.',
      steps: ['Ask each owner whether the group should be public.', 'Change visibility to private.', 'Limit who can create public groups through labels or a naming policy.'],
      impact: 'People who are not members lose access and have to ask to join.', effort: 'low',
    },
    references: [{ title: 'Data, privacy and security for Microsoft 365 Copilot', url: learn('copilot/microsoft-365/microsoft-365-copilot-privacy') }], frameworks: share,
    evaluate({ data }) {
      const hits = data.groups.filter((g) => g.visibility === 'Public');
      const evidence = [
        { dataset: 'groups' as const, label: 'Microsoft 365 groups', value: data.groups.length },
        { dataset: 'groups' as const, label: 'Public', value: hits.length },
      ];
      if (!data.groups.length) return outcome('NOT_APPLICABLE', 'The tenant has no Microsoft 365 groups.', evidence);
      if (!hits.length) return outcome('PASS', 'No group is public.', evidence);
      return outcome(pct(hits.length, data.groups.length) <= 10 ? 'WARNING' : 'FAIL', `${n(hits.length, 'group is', 'groups are')} open to everyone in the organisation.`, evidence, hits.map((g) => ({ type: 'group', id: g.id, name: g.displayName, detail: `${g.memberCount} members` })));
    },
  }),
  define({
    id: 'SP-008', title: 'Groups have at least two owners', category: 'sharepoint', severity: 'medium', copilot: 'governance',
    description: 'Finds Microsoft 365 groups with no owner, or with a single owner.',
    rationale: 'A group with one owner becomes ownerless the day that person leaves.',
    datasets: ['groups'],
    remediation: {
      summary: 'Assign two owners to each group.',
      steps: ['Start with groups that have no owner.', 'Turn on the ownerless group policy to ask active members.', 'Add a second owner to the rest.'],
      impact: 'None for users.', effort: 'low',
    },
    references: [{ title: 'Manage ownerless Microsoft 365 groups and teams', url: learn('microsoft-365/admin/create-groups/ownerless-groups-teams') }], frameworks: own,
    evaluate({ data }) {
      const none = data.groups.filter((g) => g.ownerCount === 0), one = data.groups.filter((g) => g.ownerCount === 1);
      const evidence = [
        { dataset: 'groups' as const, label: 'No owner', value: none.length },
        { dataset: 'groups' as const, label: 'One owner', value: one.length },
      ];
      if (!data.groups.length) return outcome('NOT_APPLICABLE', 'The tenant has no Microsoft 365 groups.', evidence);
      const refs = [...none, ...one].map((g) => ({ type: 'group' as const, id: g.id, name: g.displayName, detail: g.ownerCount ? 'One owner' : 'No owner' }));
      if (none.length) return outcome('FAIL', `${n(none.length, 'group has', 'groups have')} no owner.`, evidence, refs);
      if (one.length) return outcome('WARNING', `${n(one.length, 'group has', 'groups have')} only one owner.`, evidence, refs);
      return outcome('PASS', 'Every group has at least two owners.', evidence);
    },
  }),
  define({
    id: 'SP-009', title: 'No files are shared with anyone links', category: 'sharepoint', severity: 'high', copilot: 'oversharing',
    description: 'Looks for items shared through anonymous links at the top level of each group site\'s default library. This is an item-level check with limited depth.',
    rationale: 'These files can be opened by anyone who gets hold of the link.',
    datasets: ['siteSharing'],
    remediation: {
      summary: 'Remove the links, or replace them with links for specific people.',
      steps: ['Ask the site owner whether each link is still needed.', 'Remove the link under Manage access.', 'Lower the sharing level for the site.'],
      impact: 'People who use the link lose access.', effort: 'medium',
    },
    references: [{ title: 'Data access governance reports', url: learn('sharepoint/data-access-governance-reports') }], frameworks: share,
    evaluate({ data }) {
      const hits = data.siteSharing.filter((s) => s.anonymousItems > 0);
      const evidence = [
        { dataset: 'siteSharing' as const, label: 'Items scanned', value: data.siteSharing.reduce((t, s) => t + s.itemsScanned, 0) },
        { dataset: 'siteSharing' as const, label: 'Items with anyone links', value: hits.reduce((t, s) => t + s.anonymousItems, 0) },
      ];
      if (!hits.length) return outcome('PASS', 'No anyone links were found in the scanned items.', evidence);
      return outcome('FAIL', `${n(hits.length, 'site has', 'sites have')} items shared through anyone links.`, evidence, hits.map((s) => ({ type: 'site', id: s.siteId, name: s.siteName, detail: n(s.anonymousItems, 'item') })));
    },
  }),
  define({
    id: 'SP-010', title: 'Organisation-wide links are limited', category: 'sharepoint', severity: 'medium', copilot: 'oversharing',
    description: 'Looks for items shared with everyone in the organisation, in the same scan as SP-009.',
    rationale: 'Once someone has opened such a link, the content can appear in their search and Copilot answers.',
    datasets: ['siteSharing'],
    remediation: {
      summary: 'Change the default link type to specific people and clean up existing links.',
      steps: ['Set the default sharing link to "Specific people".', 'Review the listed sites with their owners.', 'Remove links that are too broad.'],
      impact: 'Users choose recipients each time they share.', effort: 'medium',
    },
    references: [{ title: 'Change the default sharing link', url: learn('sharepoint/change-default-sharing-link') }], frameworks: share,
    evaluate({ data }) {
      const hits = data.siteSharing.filter((s) => s.organisationItems > 0);
      const evidence = [{ dataset: 'siteSharing' as const, label: 'Items with organisation-wide links', value: hits.reduce((t, s) => t + s.organisationItems, 0) }];
      if (!hits.length) return outcome('PASS', 'No organisation-wide links were found in the scanned items.', evidence);
      return outcome('FAIL', `${n(hits.length, 'site has', 'sites have')} items shared with the whole organisation.`, evidence, hits.map((s) => ({ type: 'site', id: s.siteId, name: s.siteName, detail: n(s.organisationItems, 'item') })));
    },
  }),
  define({
    id: 'SP-011', title: 'Idle sessions are signed out', category: 'sharepoint', severity: 'low',
    description: 'Checks whether SharePoint signs out inactive browser sessions.',
    rationale: 'It limits what someone can reach on a shared or unlocked computer.',
    datasets: ['sharepointSettings'],
    remediation: {
      summary: 'Turn on idle session sign-out.',
      steps: ['Check whether you already use the Microsoft 365 idle session timeout, which replaces this setting.', 'Otherwise turn it on under Access control in the SharePoint admin center.'],
      impact: 'Users on unmanaged devices are signed out after inactivity.', effort: 'low',
    },
    references: [{ title: 'Sign out inactive users', url: learn('sharepoint/sign-out-inactive-users') }],
    frameworks: [{ framework: 'NIST-CSF-2.0', ref: 'PR.AA-03' }, { framework: 'ISO-27001-2022', ref: 'A.8.5' }],
    evaluate({ data }) {
      const on = data.sharepointSettings.idleSignOutEnabled;
      const evidence = [{ dataset: 'sharepointSettings' as const, label: 'Idle session sign-out', value: on ? 'On' : 'Off' }];
      return on ? outcome('PASS', 'Idle sessions are signed out.', evidence) : outcome('WARNING', 'SharePoint idle session sign-out is off. The Microsoft 365 idle timeout is a separate setting that Guardian does not read.', evidence);
    },
  }),
];
