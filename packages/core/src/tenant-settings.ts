import { SHARING_LABEL } from './controls/sharepoint';
import type { AuthorizationPolicy, DatasetKey, Severity, SharePointSettings } from './types';

const yes = (v: boolean) => (v ? 'Yes' : 'No');
const INVITE: Record<string, string> = { none: 'Nobody', adminsAndGuestInviters: 'Administrators, and people with the role Guest Inviter', adminsGuestInvitersAndAllMembers: 'Everyone who works here, but not guests', everyone: 'Everyone, also guests' };
const GUEST: Record<string, string> = { '2af84b1e-32c8-42b7-82bc-daa82404023b': 'Only their own account', '10dae51f-b6af-4016-8d66-8c2a99b929b3': 'Limited, which is the standard. They can still look up some people and groups', 'a0b1b346-4d3e-4e8b-98f8-753987be4970': 'The same as people who work here' };

/** One setting in words. `open` is higher when the setting lets more happen, and null when that is not known. */
export interface TenantSetting { name: string; value: string; open: number | null; /** How soon to look when it opened up. */ priority: Severity }

const rank = (keys: string[], v: string) => { const i = keys.indexOf(v); return i < 0 ? null : i; };
function consent(policies: string[]): Pick<TenantSetting, 'value' | 'open'> {
  const own = policies.filter((p) => p.startsWith('ManagePermissionGrantsForSelf.')).map((p) => p.split('.').pop()!).sort(), all = (k: string) => own.every((c) => c === k);
  if (!own.length) return { value: 'No', open: 0 };
  if (all('microsoft-user-default-low')) return { value: 'Only for permissions with low impact', open: 1 };
  if (all('microsoft-user-default-recommended')) return { value: 'Within the limits that Microsoft recommends', open: 2 };
  if (own.includes('microsoft-user-default-legacy')) return { value: 'Yes, for all permissions that do not need an administrator', open: 3 };
  return { value: `By the policy ${own.join(', ')}`, open: null };
}
export function userSettings(a: AuthorizationPolicy): TenantSetting[] {
  const guest = a.guestUserRoleId.toLowerCase();
  return [
    { name: 'Who can invite guests', value: INVITE[a.allowInvitesFrom] ?? a.allowInvitesFrom, open: rank(Object.keys(INVITE), a.allowInvitesFrom), priority: 'high' },
    { name: 'What guests can see', value: GUEST[guest] ?? 'A level that Lantern does not know', open: rank(Object.keys(GUEST), guest), priority: 'high' },
    { name: 'Users can register apps', value: yes(a.allowedToCreateApps), open: Number(a.allowedToCreateApps), priority: 'medium' },
    { name: 'Users can approve apps', ...consent(a.permissionGrantPolicies), priority: 'high' },
  ];
}
export function sharingSettings(s: SharePointSettings): TenantSetting[] {
  return [
    { name: 'Sharing outside the organisation', value: SHARING_LABEL[s.sharingCapability] ?? s.sharingCapability, open: rank(Object.keys(SHARING_LABEL), s.sharingCapability), priority: 'high' },
    // A list of blocked domains and a list of allowed ones both limit sharing, but the second limits it more.
    { name: 'Which domains', value: { none: 'Any', allowList: 'Only those on a list', blockList: 'All but those on a list' }[s.sharingDomainRestrictionMode] ?? s.sharingDomainRestrictionMode, open: rank(['allowList', 'blockList', 'none'], s.sharingDomainRestrictionMode), priority: 'medium' },
    { name: 'Guests can share further', value: yes(s.isResharingByExternalUsersEnabled), open: Number(s.isResharingByExternalUsersEnabled), priority: 'medium' },
    { name: 'Old sign-in methods allowed', value: yes(s.isLegacyAuthProtocolsEnabled), open: Number(s.isLegacyAuthProtocolsEnabled), priority: 'high' },
    { name: 'Signs out idle browsers', value: yes(s.idleSignOutEnabled), open: Number(!s.idleSignOutEnabled), priority: 'medium' },
  ];
}
export interface SettingChange { dataset: DatasetKey; priority: Severity; name: string; detail: string }
/** Settings whose words differ. One that opened up, or that cannot be ranked, is worth a look. */
export function settingChanges(dataset: DatasetKey, before: TenantSetting[], after: TenantSetting[]): SettingChange[] {
  return after.flatMap((a, i) => {
    const b = before[i]!; if (a.value === b.value) return [];
    return [{ dataset, name: a.name, detail: `Was: ${b.value}. Now: ${a.value}.`, priority: a.open === null || b.open === null ? 'medium' as const : a.open > b.open ? a.priority : 'low' as const }];
  });
}
