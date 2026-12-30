import { ACCOUNT_KINDS } from './account-kinds';
import { daysUntil, n } from './controls/helpers';
import { skuName } from './controls/operations';
import { SHARING_LABEL } from './controls/sharepoint';
import { mailReview } from './mail-domains';
import { outsideCompanies } from './outside';
import { policyReview } from './policy-review';
import type { Block } from './reports';
import type { DatasetKey, DatasetMap, Datasets } from './types';

/** Longer lists than this belong in a list, not in a document. What is left out is always counted. */
export const HANDBOOK_ROWS = 300;
const NAMES = 10;
const INVITE: Record<string, string> = { none: 'Nobody', adminsAndGuestInviters: 'Administrators, and people with the role Guest Inviter', adminsGuestInvitersAndAllMembers: 'Everyone who works here, but not guests', everyone: 'Everyone, also guests' };
const GUEST: Record<string, string> = { 'a0b1b346-4d3e-4e8b-98f8-753987be4970': 'The same as people who work here', '10dae51f-b6af-4016-8d66-8c2a99b929b3': 'Limited, which is the standard. They can still look up some people and groups', '2af84b1e-32c8-42b7-82bc-daa82404023b': 'Only their own account' };
/** What Lantern cannot read, and the next person will ask about. */
const BY_HAND = ['Who to call when something is wrong', 'Who owns the agreement with Microsoft or the reseller', 'Where the sign-in for the emergency accounts is kept', 'Who may ask for a new account or a new role', 'Backup of mail, OneDrive and SharePoint', 'Where the domains are registered', 'Other systems that sign in with Microsoft 365', 'Known problems and work that is planned'];

const few = (xs: string[], none = 'None') => (xs.length > NAMES ? `${xs.slice(0, NAMES).join(', ')} and ${xs.length - NAMES} more` : xs.join(', ') || none);
const byName = <T>(name: (x: T) => string) => (a: T, b: T) => name(a).localeCompare(name(b));
const yes = (b: boolean) => (b ? 'Yes' : 'No');

/** How the tenant is set up, for someone who takes over. It describes and does not judge. */
export function handbook(d: Datasets, now: Date, inactiveDays: number): { summary: string[]; blocks: Block[] } {
  // A dataset can be missing altogether in an older assessment.
  const read = <K extends DatasetKey>(k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
  const blocks: Block[] = [], text = (t: string) => blocks.push({ type: 'text', text: t });
  /** A chapter always comes, so that nobody takes missing data for something that does not exist. */
  const chapter = (title: string, needs: DatasetKey[], fill: () => void) => {
    blocks.push({ type: 'heading', text: title });
    if (needs.some((k) => read(k) === null)) return void text('This could not be read, so it is not known.');
    if (needs.some((k) => d[k].status === 'partial')) text('Not everything could be read, so something can be missing here.');
    fill();
  };
  const table = (columns: string[], rows: string[][], none: string) => { if (!rows.length) return void text(none); blocks.push({ type: 'table', columns, rows: rows.slice(0, HANDBOOK_ROWS) }); if (rows.length > HANDBOOK_ROWS) text(`And ${(rows.length - HANDBOOK_ROWS).toLocaleString('en-US')} more, which are in Lantern.`); };
  const users = read('users') ?? [], roles = read('roleAssignments') ?? [], groups = read('groups') ?? [], apps = (read('servicePrincipals') ?? []).filter((s) => !s.microsoftFirstParty), org = read('organisation'), person = new Map(users.map((u) => [u.id, u]));

  chapter('The organisation', ['organisation'], () => blocks.push({ type: 'table', columns: ['What', 'Value'], rows: [['Name', org!.displayName], ['Tenant ID', org!.id], ['Domains', org!.domains.join(', ')]] }));
  chapter('Accounts', ['users'], () => {
    const count = (f: (u: (typeof users)[number]) => boolean) => users.filter(f).length.toLocaleString('en-US');
    blocks.push({ type: 'table', columns: ['Accounts', 'Number'], rows: [['For people and systems here', count((u) => u.userType === 'Member')], ['Guests', count((u) => u.userType === 'Guest')], ['Turned off', count((u) => !u.accountEnabled)], ['From your local Active Directory', count((u) => u.onPremisesSyncEnabled)]] });
  });
  chapter('Accounts with a special use', ['users'], () => table(['Account', 'Address', 'Used as'], users.filter((u) => u.kind).sort(byName((u) => u.kind! + u.displayName)).map((u) => [u.displayName, u.userPrincipalName, ACCOUNT_KINDS[u.kind!].label]), 'No account is marked in Lantern as an emergency account, a test account, shared or used by a system. That does not mean that there are none.'));
  chapter('Administrators', ['roleAssignments', 'users'], () => {
    text('Roles that are active now. Roles that someone can activate for a while are not read.');
    const held = new Map<string, typeof roles>(); for (const r of roles) { const l = held.get(r.principalId); if (l) l.push(r); else held.set(r.principalId, [r]); }
    table(['Name', 'What it is', 'Roles'], [...held.values()].sort(byName((r) => r[0]!.principalName)).map((mine) => {
      const r = mine[0]!, u = person.get(r.principalId);
      return [r.principalName, r.principalType === 'group' ? 'Group' : r.principalType === 'servicePrincipal' ? 'App' : !u ? 'Account' : `${u.userType === 'Guest' ? 'Guest' : 'Account'}${u.accountEnabled ? '' : ', turned off'}`, [...new Set(mine.map((x) => (x.scope === '/' ? x.roleName : `${x.roleName} (part of the tenant)`)))].sort().join(', ')];
    }), 'Nobody has an active role.');
  });
  chapter('Sign-in rules', ['caPolicies', 'securityDefaults'], () => {
    const p = policyReview(d, now)!;
    text(`Security defaults are ${read('securityDefaults')!.isEnabled ? 'on' : 'off'}.`);
    table(['Policy', 'State', 'What it does', 'Accounts'], p.rows.map((x) => [x.name, x.state, x.does, x.reaches === null ? 'Not known' : `${x.reaches.toLocaleString('en-US')}${x.unsure ? `, perhaps ${x.unsure.toLocaleString('en-US')} more` : ''}`]), 'There are no Conditional Access policies.');
    const out = p.rows.filter((x) => x.state === 'On' && x.out.length); if (out.length) { text('These accounts are left out of a policy that is on.'); table(['Policy', 'Exceptions'], out.map((x) => [x.name, few(x.out)]), ''); }
  });
  chapter('What users and guests may do', ['authorizationPolicy'], () => {
    const a = read('authorizationPolicy')!, consent = a.permissionGrantPolicies.filter((p) => p.startsWith('ManagePermissionGrantsForSelf.')).map((p) => p.split('.').pop()!);
    blocks.push({ type: 'table', columns: ['Setting', 'Value'], rows: [['Who can invite guests', INVITE[a.allowInvitesFrom] ?? a.allowInvitesFrom], ['What guests can see', GUEST[a.guestUserRoleId.toLowerCase()] ?? 'A level that Lantern does not know'], ['Users can register apps', yes(a.allowedToCreateApps)],
      ['Users can approve apps', !consent.length ? 'No' : consent.every((c) => c === 'microsoft-user-default-low') ? 'Only for permissions with low impact' : consent.every((c) => c === 'microsoft-user-default-recommended') ? 'Within the limits that Microsoft recommends' : consent.some((c) => c === 'microsoft-user-default-legacy') ? 'Yes, for all permissions that do not need an administrator' : `By the policy ${consent.join(', ')}`]] });
  });
  chapter('Domains and mail', ['mailDomains'], () => table(['Domain', 'Mail goes to', 'SPF', 'DKIM', 'DMARC'], mailReview(d)!.rows.map((r) => [r.domain, r.mail, r.spf, r.dkim, r.dmarc]), 'There is no domain besides onmicrosoft.com.'));
  chapter('SharePoint and OneDrive', ['sharepointSettings'], () => {
    const s = read('sharepointSettings')!;
    blocks.push({ type: 'table', columns: ['Setting', 'Value'], rows: [['Sharing outside the organisation', SHARING_LABEL[s.sharingCapability]], ['Which domains', { none: 'Any', allowList: 'Only those on a list', blockList: 'All but those on a list' }[s.sharingDomainRestrictionMode]], ['Guests can share further', yes(s.isResharingByExternalUsersEnabled)], ['Old sign-in methods allowed', yes(s.isLegacyAuthProtocolsEnabled)], ['Signs out idle browsers', yes(s.idleSignOutEnabled)]] });
  });
  chapter('Apps with access', ['servicePrincipals'], () => {
    const strong = apps.filter((a) => a.applicationPermissions.length || a.tenantWideScopes.length).sort(byName((a) => a.displayName)), rest = apps.length - strong.length;
    text(`Apps that are not from Microsoft and have been given permissions for the whole tenant.${rest ? ` ${n(rest, 'more app has', 'more apps have')} no such permissions.` : ''}`);
    table(['App', 'Publisher', 'By itself', 'For its users'], strong.map((a) => [`${a.displayName}${a.accountEnabled ? '' : ' (turned off)'}`, a.publisher ?? 'Not stated', few(a.applicationPermissions), few(a.tenantWideScopes)]), 'No such app was found.');
  });
  chapter('Secrets and certificates', ['applications'], () => {
    text('When one runs out, whatever uses it stops. The secrets themselves cannot be read.');
    table(['App', 'Type', 'Runs out', 'Owners'], read('applications')!.flatMap((a) => a.credentials.map((c) => ({ a, c }))).sort(byName((x) => x.c.endDateTime)).map(({ a, c }) => [a.displayName, c.type === 'secret' ? 'Secret' : 'Certificate', `${c.endDateTime.slice(0, 10)}${daysUntil(c.endDateTime, now) < 0 ? ', has run out' : ''}`, String(a.ownerCount)]), 'No app has a secret or a certificate.');
  });
  chapter('Licences', ['skus'], () => table(['Product', 'Bought', 'Assigned'], [...read('skus')!].map((s) => [skuName(s.skuPartNumber), s.enabled.toLocaleString('en-US'), s.consumed.toLocaleString('en-US')]).sort(byName((r) => r[0]!)), 'There are no subscriptions.'));
  chapter('Teams and groups', ['groups'], () => table(['Name', 'Type', 'Open to', 'Owners', 'Members', 'Guests'], [...groups].sort((a, b) => Number(b.isTeam) - Number(a.isTeam) || b.memberCount - a.memberCount || a.displayName.localeCompare(b.displayName)).map((g) => [g.displayName, g.isTeam ? 'Team' : 'Group', g.visibility === 'Public' ? 'Everyone' : 'Members', g.ownerIds && read('users') ? few(g.ownerIds.map((o) => person.get(o)?.displayName ?? 'Not in the user list')) : `${g.ownerCount}, names not read`, String(g.memberCount), String(g.guestIds.length)]), 'There are no teams or groups.'));
  chapter('Outside companies', ['users', 'groups'], () => table(['Company', 'People', 'Teams and groups'], outsideCompanies(d, now, inactiveDays)!.rows.map((r) => [r.name, String(r.people), few(r.spaces)]), 'Nobody from outside has an account here.'));
  blocks.push({ type: 'heading', text: 'To fill in by hand' }, { type: 'text', text: 'Lantern cannot know this. Write it in the Word file before you hand it over. Never write a password here.' }, { type: 'table', columns: ['What', 'Answer'], rows: BY_HAND.map((x) => [x, '']) });

  const count = (k: DatasetKey, x: number, one: string, many: string) => (read(k) === null ? [] : [n(x, one, many)]), parts = [...count('users', users.filter((u) => u.userType === 'Member').length, 'account', 'accounts'), ...count('groups', groups.length, 'team or group', 'teams and groups'), ...count('caPolicies', read('caPolicies')?.length ?? 0, 'sign-in policy', 'sign-in policies'), ...count('servicePrincipals', apps.length, 'app that is not from Microsoft', 'apps that are not from Microsoft')];
  return { blocks, summary: ['This is how the tenant is set up, for someone who takes over or needs an overview. It describes, and does not say what is good or bad.', ...(parts.length ? [`It has ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.`] : []), 'It names administrators, exceptions and apps. Share it only with people who need it.'] };
}
