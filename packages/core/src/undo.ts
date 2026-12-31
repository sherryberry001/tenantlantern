import { dmarcState, DMARC_RANK, spfState } from './mail-domains';
import { API_APP_IDS } from './microsoft-apis';
import { connect, generateScript, GUID, param, removalScript, scriptCode, sharingScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, MailDomain, RoleAssignment, SharePointSettings } from './types';

/** What is needed to put a change back: IDs and earlier values. It is saved with the change, since the evidence is deleted. */
export type Undo =
  | { kind: 'role'; principal: string; type: RoleAssignment['principalType']; role: string; scope: string; /** The role came through a group. */ viaGroup: boolean }
  | { kind: 'app'; app: string; permissions: string[] }
  | { kind: 'credential'; app: string; keys: { id: string; type: 'secret' | 'certificate' }[] }
  | { kind: 'policyOff'; policy: string }
  | { kind: 'policyGone'; policy: string }
  | { kind: 'policyEdit'; policy: string }
  | { kind: 'exception'; policy: string; users: string[]; groups: string[] }
  | { kind: 'exceptionGroup'; group: string; users: string[] }
  | { kind: 'groupOpen'; group: string }
  | { kind: 'mfa'; user: string }
  | { kind: 'setting'; setting: 'invites' | 'guestLevel' | 'consent' | 'sharing' | 'oldSignIn' | 'securityDefaults'; was: string[] }
  | { kind: 'mail'; domain: string; part: 'mx' | 'dmarc' | 'spf'; was: string[] };

export interface UndoPlan { steps: string[]; /** A script to review. null when it is safer by hand. */ script: string | null; /** What can go wrong. */ careful: string }

const GLOBAL_ADMIN = '62e90394-69f5-4237-9190-012177145e10';
const quoted = (xs: string[]) => xs.map((x) => `    '${x}'`).join('\n'), guids = (xs: string[]) => xs.filter((x) => GUID.test(x));
const change = (title: string, modules: string[], permissions: string[], impact: string, rollback: string, body: string) => scriptCode({ title, kind: 'change', modules, permissions, impact, rollback }, `${param}${connect(permissions)}\n${body}`);

function roleScript(u: Extract<Undo, { kind: 'role' }>): string | null {
  if (u.viaGroup || !GUID.test(u.principal) || !GUID.test(u.role) || !/^\/(?:(?:administrativeUnits\/)?[0-9a-f-]{36})?$/i.test(u.scope)) return null;
  const user = u.type === 'user', permissions = ['RoleManagement.ReadWrite.Directory', ...(user ? ['User.Read.All'] : [])];
  return change('Take back a role', ['Microsoft.Graph.Identity.Governance', ...(user ? ['Microsoft.Graph.Users'] : [])], permissions, 'One account, group or app loses one admin role. Other roles are not changed.', 'Give the role again in the Entra admin center. The script prints what it removes.', `$principalId = '${u.principal}'
$roleId = '${u.role}'
$scope = '${u.scope}'
${user ? `$user = Get-MgUser -UserId $principalId -Property Id, DisplayName, UserPrincipalName
if ((Get-MgContext).Account -eq $user.UserPrincipalName) { throw 'This is the account you are signed in with. Use another administrator.' }
$name = "$($user.DisplayName) ($($user.UserPrincipalName))"` : '$name = $principalId'}
$rows = @(Get-MgRoleManagementDirectoryRoleAssignment -Filter "principalId eq '$principalId'" -All | Where-Object { $_.RoleDefinitionId -eq $roleId -and $_.DirectoryScopeId -eq $scope })
if (-not $rows) { Write-Host "$name does not have the role any more."; return }
${u.role.toLowerCase() === GLOBAL_ADMIN ? `$others = @(Get-MgRoleManagementDirectoryRoleAssignment -Filter "roleDefinitionId eq '$roleId'" -All | Where-Object { $_.PrincipalId -ne $principalId })
if (-not $others) { throw 'Nobody else is Global Administrator. Give the role to someone else first.' }
` : ''}foreach ($row in $rows) {
    if ($PSCmdlet.ShouldProcess($name, "Remove role $roleId in scope $scope")) {
        Remove-MgRoleManagementDirectoryRoleAssignment -UnifiedRoleAssignmentId $row.Id -Confirm:$false
        Write-Host "Removed role $roleId in scope $scope from $name"
    }
}`);
}
function appScript(u: Extract<Undo, { kind: 'app' }>): string | null {
  // Permission names of other companies are free text, so anything unusual stays out of the code.
  const names = u.permissions.filter((p) => /^[A-Za-z0-9._-]{1,120}$/.test(p));
  if (!GUID.test(u.app) || !names.length || names.length < u.permissions.length) return null;
  return change('Take back permissions from an app', ['Microsoft.Graph.Applications'], ['Application.Read.All', 'AppRoleAssignment.ReadWrite.All'], 'The app loses the permissions below, and what it does with them stops. A session it already has can work until it expires. Other permissions are not changed.', 'Grant admin consent again in the Entra admin center. The script prints what it removes.', `$appId = '${u.app}'
# Delete the permissions you want to keep.
$permissions = @(
${quoted(names)}
)
# Microsoft Graph, Exchange Online and SharePoint Online.
$apis = @(
${quoted(API_APP_IDS)}
)
$app = Get-MgServicePrincipal -ServicePrincipalId $appId -Property Id, DisplayName
$found = 0
foreach ($row in @(Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $appId -All)) {
    $api = Get-MgServicePrincipal -ServicePrincipalId $row.ResourceId -Property Id, AppId, DisplayName, AppRoles
    if ($api.AppId -notin $apis) { continue }
    $permission = ($api.AppRoles | Where-Object { $_.Id -eq $row.AppRoleId }).Value
    if ($permission -notin $permissions -and $row.AppRoleId -notin $permissions) { continue }
    $found++
    if ($PSCmdlet.ShouldProcess($app.DisplayName, "Remove $permission in $($api.DisplayName)")) {
        Remove-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $appId -AppRoleAssignmentId $row.Id -Confirm:$false
        Write-Host "Removed $permission in $($api.DisplayName) from $($app.DisplayName)"
    }
}
if (-not $found) { Write-Host "$($app.DisplayName) does not have these permissions any more." }`);
}
function secretScript(u: Extract<Undo, { kind: 'credential' }>): string | null {
  const keys = guids(u.keys.filter((k) => k.type === 'secret').map((k) => k.id)); if (!GUID.test(u.app) || !keys.length) return null;
  return change('Remove new secrets from an app', ['Microsoft.Graph.Applications'], ['Application.ReadWrite.All'], 'Anything that signs in with these secrets stops working.', 'A removed secret cannot come back. Create a new one if it was needed.', `$appId = '${u.app}'
# IDs of the secrets. The secrets themselves can never be read.
$keys = @(
${quoted(keys)}
)
$app = Get-MgApplication -ApplicationId $appId -Property Id, DisplayName, PasswordCredentials, KeyCredentials
$left = @(@($app.PasswordCredentials) + @($app.KeyCredentials) | Where-Object { $_ -and $_.KeyId -notin $keys })
if (-not $left) { Write-Warning "$($app.DisplayName) has no other credential and cannot sign in by itself without these." }
foreach ($key in $keys) {
    if ($key -notin @($app.PasswordCredentials).KeyId) { Write-Host "Secret $key is already gone."; continue }
    if ($PSCmdlet.ShouldProcess($app.DisplayName, "Remove secret $key")) {
        Remove-MgApplicationPassword -ApplicationId $appId -KeyId $key -Confirm:$false
        Write-Host "Removed secret $key from $($app.DisplayName)"
    }
}`);
}
const policyScript = (policy: string) => (!GUID.test(policy) ? null : change('Turn on a policy again', ['Microsoft.Graph.Identity.SignIns'], ['Policy.Read.All', 'Policy.ReadWrite.ConditionalAccess', 'Application.Read.All'], 'The policy applies to everyone it covers at the next sign-in. Check that your emergency access accounts are exempt first.', "Run Update-MgIdentityConditionalAccessPolicy with -State 'disabled', or the state that the script prints.", `$policyId = '${policy}'
$policy = Get-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $policyId
Write-Host "$($policy.DisplayName) is now: $($policy.State)"
if ($policy.State -eq 'enabled') { return }
if ($PSCmdlet.ShouldProcess($policy.DisplayName, 'Turn on the policy')) {
    Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $policyId -State 'enabled' -Confirm:$false
    Write-Host 'Turned on.'
}`));

const INVITES = ['none', 'adminsAndGuestInviters', 'adminsGuestInvitersAndAllMembers', 'everyone'], AUTHZ = ['Policy.Read.All', 'Policy.ReadWrite.Authorization'];
const userSetting = (title: string, impact: string, args: string, before = '') => change(title, ['Microsoft.Graph.Identity.SignIns'], AUTHZ, impact, 'The script prints the current values before the change. Set them back with the same cmdlet.', `$current = Get-MgPolicyAuthorizationPolicy
Write-Host 'Current values. Save this for rollback:'
$current | Select-Object AllowInvitesFrom, GuestUserRoleId, DefaultUserRolePermissions | ConvertTo-Json -Depth 5
${before}if ($PSCmdlet.ShouldProcess('Authorization policy', '${title}')) {
    Update-MgPolicyAuthorizationPolicy ${args} -Confirm:$false
    Write-Host 'Updated.'
}`);
const SETTING: Record<Extract<Undo, { kind: 'setting' }>['setting'], { where: string; careful: string; script: (was: string[]) => string | null }> = {
  invites: { where: 'In the Entra admin center, open External Identities, External collaboration settings, and set the earlier level under Guest invite settings.', careful: 'Guests that were invited in the meantime stay. Look at new guests in the list of changes.', script: ([w]) => (w && INVITES.includes(w) ? userSetting('Set who can invite guests', 'Some people can no longer invite guests. Guests keep their access.', `-AllowInvitesFrom '${w}'`) : null) },
  guestLevel: { where: 'In the Entra admin center, open External Identities, External collaboration settings, and set the earlier level under Guest user access.', careful: 'Apps that guests use can depend on what they can see.', script: ([w]) => (w && GUID.test(w) ? userSetting('Set what guests can see', 'Guests can see less of the directory.', `-GuestUserRoleId '${w}'`) : null) },
  consent: {
    where: 'In the Entra admin center, open Enterprise applications, Consent and permissions, and set the earlier level under User consent settings.', careful: 'Apps that people approved in the meantime keep their access. Look at them on the Applications page.',
    script: (was) => (was.every((p) => /^ManagePermissionGrantsForSelf\.[A-Za-z0-9-]{1,100}$/.test(p)) ? userSetting('Set how users can approve apps', 'Users can approve fewer apps by themselves. Apps they have approved keep their access.', '-DefaultUserRolePermissions @{ permissionGrantPoliciesAssigned = $assigned }', `# Policies for groups and chats are kept as they are.
$assigned = @($current.DefaultUserRolePermissions.PermissionGrantPoliciesAssigned | Where-Object { $_ -notlike 'ManagePermissionGrantsForSelf.*' })
$assigned += @(
${quoted(was)}
)
`) : null),
  },
  sharing: { where: 'In the SharePoint admin center, open Policies, Sharing, and set the earlier level for SharePoint. OneDrive cannot be more open than SharePoint.', careful: 'Links that are more open than the level stop working. Sites with a stricter level of their own keep it.', script: ([w]) => sharingScript(w ?? '') },
  oldSignIn: { where: 'In the SharePoint admin center, open Policies, Access control, Apps that do not use modern authentication, and block access.', careful: 'Old Office versions and scripts lose access.', script: () => generateScript('SP-004')!.code },
  securityDefaults: {
    where: 'If no Conditional Access policy asks for MFA, turn on security defaults again: Entra admin center, Overview, Properties, Manage security defaults.', careful: 'Security defaults and Conditional Access cannot be used together. If the organisation has moved to Conditional Access, this change was probably meant.',
    script: () => change('Turn on security defaults', ['Microsoft.Graph.Identity.SignIns'], ['Policy.Read.All', 'Policy.ReadWrite.ConditionalAccess', 'Policy.ReadWrite.SecurityDefaults'], 'Everyone has to register for MFA, and old sign-in methods are blocked.', 'Run Update-MgPolicyIdentitySecurityDefaultEnforcementPolicy -IsEnabled:$false.', `$on = @(Get-MgIdentityConditionalAccessPolicy -All | Where-Object { $_.State -eq 'enabled' })
if ($on) { throw "$($on.Count) Conditional Access policies are on. Security defaults cannot be used together with them." }
if ($PSCmdlet.ShouldProcess('The tenant', 'Turn on security defaults')) {
    Update-MgPolicyIdentitySecurityDefaultEnforcementPolicy -IsEnabled:$true -Confirm:$false
    Write-Host 'Turned on.'
}`),
  },
};
const records = (was: string[], none: string) => (was.length ? `The earlier value: ${was.join('   ')}` : none);

/** How to put a change back, and what to think of first. */
export function undoPlan(u: Undo): UndoPlan {
  switch (u.kind) {
    case 'role': return u.viaGroup
      ? { steps: ['The role comes from a group. In the Entra admin center, open Roles and administrators, choose the role and see which group has it.', 'Remove the person from that group, or remove the role from the group.'], script: null, careful: 'Removing the role from the group takes it from everyone in the group.' }
      : { steps: ['In the Entra admin center, open Roles and administrators and choose the role.', 'Remove the assignment. With Privileged Identity Management, look under both eligible and active assignments.', 'If nobody knows why the role was given, treat the account as taken over: end its sessions and check its sign-in methods.'], script: roleScript(u), careful: 'Make sure that at least one other Global Administrator can sign in first.' };
    case 'app': return { steps: ['In the Entra admin center, open Enterprise applications, choose the app and then Permissions.', `Remove: ${u.permissions.join(', ')}.`, 'If nobody knows the app, turn off sign-in for it under Properties too.'], script: appScript(u), careful: 'Ask who runs the app first. Its jobs stop when a permission they need is gone.' };
    case 'credential': { const certs = u.keys.some((k) => k.type === 'certificate'); return { steps: ['In the Entra admin center, open App registrations, choose the app and then Certificates and secrets.', `Remove the ${certs ? (u.keys.every((k) => k.type === 'certificate') ? 'new certificate' : 'new secret and the new certificate') : 'new secret'}, by the date it was added.`, 'Look at the sign-ins of the app since the change. Someone who has the credential could act as the app.'], script: secretScript(u), careful: `A removed credential cannot come back. It can also be a planned renewal, so check that first.${certs ? ' The script only removes secrets, never certificates.' : ''}` }; }
    case 'policyOff': return { steps: ['In the Entra admin center, open Conditional Access, Policies, and choose the policy.', 'Check that emergency access accounts are exempt.', 'Set Enable policy to On.'], script: policyScript(u.policy), careful: 'People who do not meet the policy are stopped at their next sign-in.' };
    case 'policyGone': return { steps: ['In the Entra admin center, open Conditional Access, Deleted policies.', 'Choose Restore. A deleted policy is there for 30 days.', 'Restore it in report-only mode, look at it, and then turn it on.'], script: null, careful: 'After 30 days the policy has to be made again. An export or the tenant handbook can show how it looked.' };
    case 'policyEdit': return { steps: ['In the Entra admin center, open Conditional Access, Policies, and choose the policy.', 'Set back what the change describes. The audit log of the policy shows the values before and after.'], script: null, careful: 'Lantern has no script for this, because a policy has parts that Lantern does not read.' };
    case 'exception': return { steps: ['In the Entra admin center, open Conditional Access, Policies, and choose the policy.', 'Under Users, Exclude, remove the people and groups that the change names.'], script: null, careful: 'Keep emergency access accounts exempt. Lantern has no script for this, because the whole list of users has to be sent and one mistake can lock people out.' };
    case 'exceptionGroup': { const rows = u.users.map((user) => ({ group: u.group, user, owner: false, member: true })), safe = rows.length > 0 && rows.every((r) => GUID.test(r.group) && GUID.test(r.user)); return { steps: ['In the Entra admin center, open Groups and choose the group that the change names.', 'Remove the new members. The policy then covers them again.'], script: safe ? removalScript(rows, { title: 'Remove people from a group with exceptions', note: 'The policy covers these people again when they have left the group.' }) : null, careful: 'Keep emergency access accounts in the group. Someone who is a member through another group has to be removed there.' }; }
    case 'groupOpen': return { steps: ['In the Microsoft 365 admin center, open Teams and groups, choose the group and then Settings.', 'Set Privacy to Private.'], script: GUID.test(u.group) ? generateScript('SP-007', [{ type: 'group', id: u.group, name: '' }])!.code : null, careful: 'People who opened files without being members lose access. Someone who joined in the meantime is still a member.' };
    case 'mfa': return { steps: ['Ask the person, by phone, if they removed the method themselves. A new phone is a common reason.', 'If not, reset the password and end all sessions.', 'In the Entra admin center, open the account, Authentication methods, and give a Temporary Access Pass so that the person can register again.'], script: null, careful: 'Until then, whoever has the password can register a method of their own.' };
    case 'setting': { const s = SETTING[u.setting]; return { steps: [s.where], script: s.script(u.was), careful: s.careful }; }
    case 'mail': return {
      steps: [{ mx: 'Where the DNS of the domain is run, set the MX record back.', dmarc: 'Where the DNS of the domain is run, set the DMARC record back. It is a TXT record that starts with v=DMARC1.', spf: 'Where the DNS of the domain is run, set the TXT record that starts with v=spf1 back. There can only be one.' }[u.part], records(u.was, 'There was no record before.'), 'If nobody knows who changed it, change the password for the DNS service and look at who can sign in there.'],
      script: null, careful: u.part === 'mx' ? 'Mail can already have gone to the other server. Check with whoever runs it.' : 'It can take some hours before everyone sees the new value.',
    };
  }
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** Whether the change is still in the evidence. null when that data was not read, or when Lantern cannot tell. */
export function stillThere(u: Undo, d: Datasets): boolean | null {
  const read = <K extends DatasetKey>(k: K) => { const x = d[k], data = x?.data as DatasetMap[K] | null | undefined; return data && ['ok', 'partial'].includes(x.status) ? { data, full: x.status === 'ok' } : null; };
  /** Something that is missing is only gone when the whole list was read. */
  const seen = (found: boolean, full: boolean) => (found ? true : full ? false : null);
  switch (u.kind) {
    case 'role': { const r = read('roleAssignments'); return r && seen(r.data.some((x) => x.principalId === u.principal && x.roleId === u.role && x.scope === u.scope), r.full); }
    case 'app': { const r = read('servicePrincipals'); return r && seen(r.data.some((x) => x.id === u.app && u.permissions.some((p) => x.applicationPermissions.includes(p))), r.full); }
    case 'credential': { const r = read('applications'); return r && seen(r.data.some((x) => x.id === u.app && x.credentials.some((c) => u.keys.some((k) => k.id === c.keyId))), r.full); }
    case 'policyOff': case 'policyGone': { const r = read('caPolicies'), p = r?.data.find((x) => x.id === u.policy); return !r ? null : p ? p.state !== 'enabled' : r.full ? true : null; }
    case 'policyEdit': return null;
    case 'exception': { const r = read('caPolicies'); return r && seen(r.data.some((x) => x.id === u.policy && (u.users.some((i) => x.excludeUsers.includes(i)) || u.groups.some((i) => x.excludeGroups.includes(i)))), r.full); }
    case 'exceptionGroup': { const r = read('policyGroups'), g = r?.data.find((x) => x.id === u.group); return !r ? null : g ? g.memberIds && g.memberIds.some((m) => u.users.includes(m)) : r.full ? false : null; }
    case 'groupOpen': { const r = read('groups'); return r && seen(r.data.some((x) => x.id === u.group && x.visibility === 'Public'), r.full); }
    case 'mfa': { const r = read('mfaRegistration'), m = r?.data.find((x) => x.id === u.user); return !r ? null : m ? !m.isMfaRegistered : r.full ? false : null; }
    case 'setting': {
      if (u.setting === 'securityDefaults') { const r = read('securityDefaults'); return r && !r.data.isEnabled; }
      if (u.setting === 'sharing' || u.setting === 'oldSignIn') { const r = read('sharepointSettings'); return r && (u.setting === 'sharing' ? r.data.sharingCapability !== u.was[0] : r.data.isLegacyAuthProtocolsEnabled); }
      const r = read('authorizationPolicy'); if (!r) return null;
      return u.setting === 'invites' ? r.data.allowInvitesFrom !== u.was[0] : u.setting === 'guestLevel' ? r.data.guestUserRoleId.toLowerCase() !== u.was[0]?.toLowerCase() : !sameSet(selfConsent(r.data.permissionGrantPolicies), u.was);
    }
    case 'mail': {
      const r = read('mailDomains'), m = r?.data.find((x) => x.domain === u.domain); if (!r) return null; if (!m) return r.full ? false : null;
      if (u.part === 'mx') return !sameSet(m.mx, u.was);
      if (u.part === 'dmarc') return DMARC_RANK.indexOf(dmarcState(m)) < DMARC_RANK.indexOf(dmarcState({ ...m, dmarc: u.was[0] ? { on: m.domain, ...m.dmarc, record: u.was[0] } : null }));
      return !['OK', 'Not needed'].includes(spfState(m));
    }
  }
}

export const selfConsent = (policies: string[]) => policies.filter((p) => p.startsWith('ManagePermissionGrantsForSelf.'));
/** The earlier value of a tenant setting, by the name that the change has. */
export function settingUndo(name: string, before: Datasets): Undo | undefined {
  const a = before.authorizationPolicy.data, s: SharePointSettings | null = before.sharepointSettings.data;
  const of = (setting: Extract<Undo, { kind: 'setting' }>['setting'], was: string[]): Undo => ({ kind: 'setting', setting, was });
  if (name === 'Security defaults') return of('securityDefaults', []);
  if (a && name === 'Who can invite guests') return of('invites', [a.allowInvitesFrom]);
  if (a && name === 'What guests can see') return of('guestLevel', [a.guestUserRoleId]);
  if (a && name === 'Users can approve apps') return of('consent', selfConsent(a.permissionGrantPolicies));
  if (s && name === 'Sharing outside the organisation') return of('sharing', [s.sharingCapability]);
  if (s && name === 'Old sign-in methods allowed') return of('oldSignIn', []);
  return undefined;
}
/** The earlier records of a domain. */
export const mailUndo = (o: MailDomain, part: 'mx' | 'dmarc' | 'spf'): Undo => ({ kind: 'mail', domain: o.domain, part, was: part === 'mx' ? o.mx : part === 'spf' ? o.spf : o.dmarc ? [o.dmarc.record] : [] });
