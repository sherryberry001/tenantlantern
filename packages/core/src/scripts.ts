import type { EntityRef } from './types';

export interface ScriptTemplate {
  controlId: string;
  title: string;
  kind: 'change' | 'report';
  modules: string[];
  permissions: string[];
  impact: string;
  rollback: string;
  docs: { title: string; url: string }[];
  body: (affected: EntityRef[]) => string;
}
export interface GeneratedScript extends Omit<ScriptTemplate, 'body'> { code: string; filename: string }

export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Only GUIDs from tenant data ever reach a script. Display names and other free text are left out,
 * because a user could name an object so that it breaks out of a string.
 */
const ids = (refs: EntityRef[], types: EntityRef['type'][]) =>
  refs.filter((r) => types.includes(r.type) && GUID.test(r.id)).slice(0, 500).map((r) => `    '${r.id}'`).join(",\n");
const list = (name: string, refs: EntityRef[], types: EntityRef['type'][]) => `$${name} = @(\n${ids(refs, types)}\n)`;

const ps = 'https://learn.microsoft.com/en-us/powershell/module/';
const g = (m: string, c: string) => ({ title: c, url: `${ps}microsoft.graph.${m}/${c.toLowerCase()}` });
const spo = (c: string) => ({ title: c, url: `${ps}microsoft.online.sharepoint.powershell/${c.toLowerCase()}` });
export const param = `[CmdletBinding(SupportsShouldProcess, ConfirmImpact = 'High')]\nparam()\n$ErrorActionPreference = 'Stop'\n`;
export const connect = (scopes: string[]) => `Connect-MgGraph -Scopes ${scopes.map((s) => `'${s}'`).join(', ')} -NoWelcome\nWrite-Host "Connected to tenant $((Get-MgContext).TenantId)"\n`;

const caScopes = ['Policy.Read.All', 'Policy.ReadWrite.ConditionalAccess', 'Application.Read.All'];
function caPolicy(controlId: string, title: string, name: string, conditions: string, grant: string, extra = ''): ScriptTemplate {
  return {
    controlId, title, kind: 'change', modules: ['Microsoft.Graph.Identity.SignIns'], permissions: caScopes,
    impact: 'Creates the policy in report-only mode. Nobody is blocked until you turn it on yourself.',
    rollback: 'Delete the policy in the Entra admin center, or run Remove-MgIdentityConditionalAccessPolicy with the ID the script prints.',
    docs: [g('identity.signins', 'New-MgIdentityConditionalAccessPolicy')],
    body: () => `[CmdletBinding(SupportsShouldProcess, ConfirmImpact = 'High')]
param(
    # Object IDs of your emergency access accounts. They must not be locked out.
    [Parameter(Mandatory)] [ValidateNotNullOrEmpty()] [guid[]] $EmergencyAccessUserId
)
$ErrorActionPreference = 'Stop'
${connect(caScopes)}
$policy = @{
    displayName   = '${name}'
    state         = 'enabledForReportingButNotEnforced'
    conditions    = @{
${conditions}
    }
${grant}${extra}
}
if ($PSCmdlet.ShouldProcess($policy.displayName, 'Create Conditional Access policy in report-only mode')) {
    $created = New-MgIdentityConditionalAccessPolicy -BodyParameter $policy
    Write-Host "Created policy $($created.Id)"
}`,
  };
}
const everyone = `        users          = @{ includeUsers = @('All'); excludeUsers = @($EmergencyAccessUserId | ForEach-Object { "$_" }) }
        applications   = @{ includeApplications = @('All') }`;
const mfaGrant = `    grantControls = @{ operator = 'OR'; builtInControls = @('mfa') }`;
const blockGrant = `    grantControls = @{ operator = 'OR'; builtInControls = @('block') }`;

function authz(controlId: string, title: string, setting: string, args: string, impact: string, before = ''): ScriptTemplate {
  const scopes = ['Policy.Read.All', 'Policy.ReadWrite.Authorization'];
  return {
    controlId, title, kind: 'change', modules: ['Microsoft.Graph.Identity.SignIns'], permissions: scopes, impact,
    rollback: 'The script prints the current value before the change. Set it back with the same cmdlet.',
    docs: [g('identity.signins', 'Update-MgPolicyAuthorizationPolicy')],
    body: () => `${param}${connect(scopes)}
$current = Get-MgPolicyAuthorizationPolicy
Write-Host 'Current value. Save this for rollback:'
$current | Select-Object ${setting} | ConvertTo-Json -Depth 5
${before}
if ($PSCmdlet.ShouldProcess('Authorization policy', 'Update ${setting}')) {
    Update-MgPolicyAuthorizationPolicy ${args}
    Write-Host 'Updated.'
}`,
  };
}
function spoTenant(controlId: string, title: string, setting: string, value: string, impact: string): ScriptTemplate {
  return {
    controlId, title, kind: 'change', modules: ['Microsoft.Online.SharePoint.PowerShell'], permissions: ['SharePoint Administrator role'], impact,
    rollback: 'The script prints the current value before the change. Set it back with Set-SPOTenant.', docs: [spo('Set-SPOTenant')],
    body: () => `[CmdletBinding(SupportsShouldProcess, ConfirmImpact = 'High')]
param(
    # For example https://contoso-admin.sharepoint.com
    [Parameter(Mandatory)] [ValidatePattern('^https://[a-z0-9-]+-admin\\.sharepoint\\.com/?$')] [string] $AdminUrl
)
$ErrorActionPreference = 'Stop'
Connect-SPOService -Url $AdminUrl
$current = (Get-SPOTenant).${setting}
Write-Host "Current value of ${setting}: $current"
if ($PSCmdlet.ShouldProcess($AdminUrl, 'Set ${setting} to ${value.replace('$', '')}')) {
    Set-SPOTenant -${setting} ${value}
    Write-Host 'Updated. It can take a while before the change applies everywhere.'
}`,
  };
}
function disableUsers(controlId: string, title: string, type: 'user' | 'guest'): ScriptTemplate {
  // A guest is never an emergency account, so only members are held back.
  const hold = type === 'user', scopes = ['User.Read.All', 'User.EnableDisableAccount.All', 'User.RevokeSessions.All', ...(hold ? ['RoleManagement.Read.Directory'] : [])];
  return {
    controlId, title, kind: 'change', modules: ['Microsoft.Graph.Users', 'Microsoft.Graph.Users.Actions', ...(hold ? ['Microsoft.Graph.Identity.Governance'] : [])], permissions: scopes,
    impact: `Listed accounts can no longer sign in. Check the list for service accounts and shared mailboxes before you run it.${hold ? ' Accounts with Global Administrator or the directory sync role given directly are skipped. If a role comes through a group, check it yourself.' : ''}`,
    rollback: 'Run Update-MgUser -UserId <id> -AccountEnabled:$true for the account.',
    docs: [g('users', 'Update-MgUser'), g('users.actions', 'Revoke-MgUserSignInSession')],
    body: (a) => `${param}${connect(scopes)}
# Review this list and delete the lines you do not want to change.
${list('userIds', a, [type])}${hold ? `
# Global Administrator and Directory Synchronization Accounts. An unused one can be your emergency account, and the other runs the sync.
$protected = @(foreach ($role in '62e90394-69f5-4237-9190-012177145e10', 'd29b2b05-8046-44ba-8758-1e26182fcf32') {
    (Get-MgRoleManagementDirectoryRoleAssignment -Filter "roleDefinitionId eq '$role'" -All).PrincipalId
})` : ''}
foreach ($id in $userIds) {
    $user = Get-MgUser -UserId $id -Property Id, DisplayName, UserPrincipalName, AccountEnabled
    if (-not $user.AccountEnabled) { continue }${hold ? `
    if ($id -in $protected) { Write-Warning "Skipped $($user.UserPrincipalName). It has a role that needs a decision first."; continue }` : ''}
    if ($PSCmdlet.ShouldProcess($user.UserPrincipalName, 'Disable account and revoke sessions')) {
        Update-MgUser -UserId $id -AccountEnabled:$false
        Revoke-MgUserSignInSession -UserId $id | Out-Null
        Write-Host "Disabled $($user.UserPrincipalName)"
    }
}`,
  };
}

export const SCRIPT_TEMPLATES: ScriptTemplate[] = [
  caPolicy('CA-001', 'Require MFA for all users', 'Lantern - Require MFA for all users', `${everyone}\n        clientAppTypes = @('all')`, mfaGrant),
  caPolicy('CA-002', 'Block legacy authentication', 'Lantern - Block legacy authentication', `${everyone}\n        clientAppTypes = @('exchangeActiveSync', 'other')`, blockGrant),
  caPolicy('CA-003', 'Require MFA for administrators', 'Lantern - Require MFA for administrators',
    `        users          = @{\n            includeRoles = @('62e90394-69f5-4237-9190-012177145e10', 'e8611ab8-c189-46e8-94e1-60213ab1f814', '194ae4cb-b126-40b2-bd5b-6091b380977d')\n            excludeUsers = @($EmergencyAccessUserId | ForEach-Object { "$_" })\n        }\n        applications   = @{ includeApplications = @('All') }\n        clientAppTypes = @('all')`, mfaGrant),
  caPolicy('CA-005', 'Block device code flow', 'Lantern - Block device code flow', `${everyone}\n        clientAppTypes = @('all')\n        authenticationFlows = @{ transferMethods = 'deviceCodeFlow' }`, blockGrant),
  caPolicy('CA-007', 'Require MFA for risky sign-ins', 'Lantern - Require MFA for risky sign-ins', `${everyone}\n        clientAppTypes = @('all')\n        signInRiskLevels = @('high', 'medium')`, mfaGrant,
    `\n    sessionControls = @{ signInFrequency = @{ isEnabled = $true; authenticationType = 'primaryAndSecondaryAuthentication'; frequencyInterval = 'everyTime' } }`),
  authz('ID-006', 'Restrict guest invitations', 'AllowInvitesFrom', "-AllowInvitesFrom 'adminsAndGuestInviters'", 'Members can no longer invite guests. Existing guests keep their access.'),
  authz('ID-007', 'Restrict guest directory access', 'GuestUserRoleId', "-GuestUserRoleId '2af84b1e-32c8-42b7-82bc-daa82404023b'", 'Guests can only read their own directory object. Test applications used by guests.'),
  authz('APP-001', 'Limit user consent', 'DefaultUserRolePermissions', '-DefaultUserRolePermissions @{ permissionGrantPoliciesAssigned = $assigned }', 'Users can only consent to low-impact permissions for verified publishers. Classify which permissions are low impact first.',
    `# Keep every assignment that is not about users consenting for themselves.
$keep = @($current.DefaultUserRolePermissions.PermissionGrantPoliciesAssigned | Where-Object { $_ -notlike 'ManagePermissionGrantsForSelf.*' })
$assigned = $keep + 'ManagePermissionGrantsForSelf.microsoft-user-default-low'`),
  authz('APP-002', 'Stop users from registering applications', 'DefaultUserRolePermissions', '-DefaultUserRolePermissions @{ allowedToCreateApps = $false }', 'Users need the Application Developer role to register applications.'),
  disableUsers('ID-002', 'Disable inactive members', 'user'),
  disableUsers('ID-003', 'Disable inactive guests', 'guest'),
  {
    controlId: 'ID-008', title: 'Delete old guest invitations', kind: 'change', modules: ['Microsoft.Graph.Users'], permissions: ['User.ReadWrite.All'],
    impact: 'Deletes guests who never accepted. Accounts accepted since the assessment are skipped.',
    rollback: 'Restore the user from Deleted users within 30 days, or send a new invitation.', docs: [g('users', 'Remove-MgUser')],
    body: (a) => `${param}${connect(['User.ReadWrite.All'])}
${list('userIds', a, ['guest'])}
foreach ($id in $userIds) {
    $user = Get-MgUser -UserId $id -Property Id, Mail, UserType, ExternalUserState
    if ($user.UserType -ne 'Guest' -or $user.ExternalUserState -ne 'PendingAcceptance') { continue }
    if ($PSCmdlet.ShouldProcess($user.Mail, 'Delete guest with pending invitation')) {
        Remove-MgUser -UserId $id
    }
}`,
  },
  {
    controlId: 'APP-003', title: 'Report expiring application credentials', kind: 'report', modules: ['Microsoft.Graph.Applications'], permissions: ['Application.Read.All'],
    impact: 'Read-only. Writes a CSV file to the current folder.', rollback: 'Not needed.', docs: [g('applications', 'Get-MgApplication')],
    body: () => `${connect(['Application.Read.All'])}
$limit = (Get-Date).AddDays(60)
Get-MgApplication -All -Property Id, AppId, DisplayName, PasswordCredentials, KeyCredentials | ForEach-Object {
    $app = $_
    @($app.PasswordCredentials) + @($app.KeyCredentials) | Where-Object { $_ -and $_.EndDateTime -lt $limit } | ForEach-Object {
        [pscustomobject]@{ Application = $app.DisplayName; AppId = $app.AppId; KeyId = $_.KeyId; Expires = $_.EndDateTime }
    }
} | Sort-Object Expires | Export-Csv -Path ./expiring-credentials.csv -NoTypeInformation -Encoding utf8
Write-Host 'Saved expiring-credentials.csv'`,
  },
  {
    controlId: 'SP-007', title: 'Make public groups private', kind: 'change', modules: ['Microsoft.Graph.Groups'], permissions: ['Group.ReadWrite.All'],
    impact: 'People who are not members lose access. Confirm with each owner and remove groups that should stay public from the list.',
    rollback: "Run Update-MgGroup -GroupId <id> -Visibility 'Public'.", docs: [g('groups', 'Update-MgGroup')],
    body: (a) => `${param}${connect(['Group.ReadWrite.All'])}
# Review this list and delete the lines you do not want to change.
${list('groupIds', a, ['group'])}
foreach ($id in $groupIds) {
    $group = Get-MgGroup -GroupId $id -Property Id, DisplayName, Visibility
    if ($group.Visibility -ne 'Public') { continue }
    if ($PSCmdlet.ShouldProcess($group.DisplayName, 'Change visibility to Private')) {
        Update-MgGroup -GroupId $id -Visibility 'Private'
    }
}`,
  },
  spoTenant('SP-001', 'Turn off anyone links', 'SharingCapability', 'ExternalUserSharingOnly', 'Existing anyone links stop working in SharePoint and OneDrive.'),
  spoTenant('SP-002', 'Stop guests from resharing', 'PreventExternalUsersFromResharing', '$true', 'Guests must ask an owner to share further.'),
  spoTenant('SP-004', 'Block legacy authentication in SharePoint', 'LegacyAuthProtocolsEnabled', '$false', 'Old Office versions and scripts lose access.'),
  spoTenant('SP-010', 'Default to links for specific people', 'DefaultSharingLinkType', 'Direct', 'Changes the default for new links. Existing links are not changed.'),
];
/** Sets the sharing level back. null for a level that is not known, and for the most open one. */
export function sharingScript(level: string): string | null {
  const to = { disabled: 'Disabled', existingExternalUserSharingOnly: 'ExistingExternalUserSharingOnly', externalUserSharingOnly: 'ExternalUserSharingOnly' }[level];
  if (!to) return null;
  const { body, ...t } = spoTenant('SP-001', 'Set the sharing level', 'SharingCapability', to, 'Links and guests that need a more open level stop working in SharePoint and OneDrive.');
  return scriptCode(t, body([]));
}
const BY_CONTROL = new Map(SCRIPT_TEMPLATES.map((t) => [t.controlId, t]));
export const hasScript = (controlId: string) => BY_CONTROL.has(controlId);

/** Adds the heading that every script has: what it does, what it needs and how to undo it. */
export function scriptCode(t: Pick<ScriptTemplate, 'title' | 'kind' | 'modules' | 'permissions' | 'impact' | 'rollback'>, body: string): string {
  const header = `<#
.SYNOPSIS
    ${t.title}
.DESCRIPTION
    ${t.impact}
    Rollback: ${t.rollback}
.NOTES
    Modules:     ${t.modules.join(', ')}
    Permissions: ${t.permissions.join(', ')}
    Review before use.${t.kind === 'change' ? ' Run with -WhatIf first.' : ''} Lantern never runs scripts.
#>
#Requires -Version 7.2
#Requires -Modules ${t.modules.filter((m) => m !== 'Microsoft.Online.SharePoint.PowerShell').join(', ') || 'Microsoft.PowerShell.Utility'}
`.replace('#Requires -Version 7.2\n#Requires -Modules Microsoft.PowerShell.Utility\n', '#Requires -Modules Microsoft.Online.SharePoint.PowerShell\n');
  return `${header}${body}\n`;
}
export function generateScript(controlId: string, affected: EntityRef[] = []): GeneratedScript | null {
  const t = BY_CONTROL.get(controlId);
  if (!t) return null;
  const { body, ...meta } = t;
  return { ...meta, code: scriptCode({ ...meta, title: `${t.title} (${t.controlId})` }, body(affected)), filename: `${t.controlId}-${t.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ps1` };
}

/** Removes people from groups after a review. Only GUIDs reach the code, and the names are read when it runs. */
export function removalScript(rows: { group: string; user: string; owner: boolean; member: boolean }[], about = { title: 'Remove access after a review', note: 'The answers from the owner.' }): string {
  const safe = rows.filter((r) => GUID.test(r.group) && GUID.test(r.user)), owners = safe.some((r) => r.owner), bool = (b: boolean) => (b ? '$true' : '$false');
  const permissions = [owners ? 'Group.ReadWrite.All' : 'GroupMember.ReadWrite.All', 'User.ReadBasic.All'], modules = ['Microsoft.Graph.Groups', 'Microsoft.Graph.Users'];
  return scriptCode({ title: about.title, kind: 'change', modules, permissions, impact: 'The people below lose access to the team or group, and to its files. Their accounts are not changed.', rollback: 'Add the person again as member or owner. The script prints every removal.' }, `${param}${connect(permissions)}
# ${about.note} Delete the lines you do not want to change.
$remove = @(
${safe.map((r) => `    @{ Group = '${r.group}'; User = '${r.user}'; Owner = ${bool(r.owner)}; Member = ${bool(r.member)} }`).join('\n')}
)
$failed = 0
foreach ($row in $remove) {
    try {
        $group = Get-MgGroup -GroupId $row.Group -Property Id, DisplayName
        $user = Get-MgUser -UserId $row.User -Property Id, DisplayName, UserPrincipalName
        if (-not $PSCmdlet.ShouldProcess("$($user.DisplayName) ($($user.UserPrincipalName))", "Remove from $($group.DisplayName)")) { continue }
        if ($row.Owner) { Remove-MgGroupOwnerByRef -GroupId $row.Group -DirectoryObjectId $row.User -Confirm:$false }
        if ($row.Member) { Remove-MgGroupMemberByRef -GroupId $row.Group -DirectoryObjectId $row.User -Confirm:$false }
        Write-Host "Removed $($user.UserPrincipalName) from $($group.DisplayName)"
    } catch {
        $failed++
        Write-Warning "User $($row.User) in group $($row.Group) was not fully removed: $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed. Groups with a membership rule must be changed in the rule, and synced groups in your local Active Directory." }`);
}

/** Adds the suggested owners. Only GUIDs reach the code, and the names are read when it runs. */
export function addOwnersScript(rows: { group: string; user: string }[]): string | null {
  const safe = rows.filter((r) => GUID.test(r.group) && GUID.test(r.user)); if (!safe.length) return null;
  const permissions = ['Group.ReadWrite.All', 'User.ReadBasic.All'];
  return scriptCode({ title: 'Add a second owner', kind: 'change', modules: ['Microsoft.Graph.Groups', 'Microsoft.Graph.Users'], permissions, impact: 'The people below become owners. An owner can change the members and settings of the team, and delete it.', rollback: 'Run Remove-MgGroupOwnerByRef with the IDs that the script prints.' }, `${param}${connect(permissions)}
# These are suggestions. Ask each person first, and delete the lines you do not want.
$add = @(
${safe.map((r) => `    @{ Group = '${r.group}'; User = '${r.user}' }`).join('\n')}
)
$failed = 0
foreach ($row in $add) {
    try {
        $group = Get-MgGroup -GroupId $row.Group -Property Id, DisplayName
        $user = Get-MgUser -UserId $row.User -Property Id, DisplayName, UserPrincipalName
        if (-not $PSCmdlet.ShouldProcess("$($group.DisplayName)", "Make $($user.DisplayName) ($($user.UserPrincipalName)) an owner")) { continue }
        New-MgGroupOwnerByRef -GroupId $row.Group -BodyParameter @{ '@odata.id' = "https://graph.microsoft.com/v1.0/directoryObjects/$($row.User)" }
        Write-Host "Added $($user.UserPrincipalName) to $($group.DisplayName) (group $($row.Group), user $($row.User))"
    } catch {
        $failed++
        Write-Warning "User $($row.User) was not added to group $($row.Group): $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed." }`);
}

/** Turns off sign-in for apps that look unused. Nothing is deleted. Only GUIDs reach the code. */
export function turnOffAppsScript(ids: string[]): string | null {
  const safe = ids.filter((id) => GUID.test(id)); if (!safe.length) return null;
  const permissions = ['Application.ReadWrite.All'];
  return scriptCode({ title: 'Turn off apps that look unused', kind: 'change', modules: ['Microsoft.Graph.Applications'], permissions, impact: 'The apps below cannot sign in any more, and nobody can sign in to them. Access they already have can work until it expires. Nothing is deleted.', rollback: 'Run Update-MgServicePrincipal -ServicePrincipalId <id> -AccountEnabled:$true. The script prints every ID.' }, `${param}${connect(permissions)}
# Delete the lines you do not want to change.
$apps = @(
${safe.map((id) => `    '${id}'`).join('\n')}
)
$failed = 0
foreach ($id in $apps) {
    try {
        $app = Get-MgServicePrincipal -ServicePrincipalId $id -Property Id, DisplayName, AccountEnabled
        if (-not $app.AccountEnabled) { Write-Host "$($app.DisplayName) is already off."; continue }
        if (-not $PSCmdlet.ShouldProcess("$($app.DisplayName) ($id)", 'Turn off sign-in')) { continue }
        Update-MgServicePrincipal -ServicePrincipalId $id -AccountEnabled:$false
        Write-Host "Turned off $($app.DisplayName) ($id)"
    } catch {
        $failed++
        Write-Warning "App $id was not turned off: $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed." }`);
}

/** Takes the admin roles from accounts that cannot sign in. Each account is checked again when it runs, so one that came back is left alone. */
export function deadRolesScript(users: string[]): string | null {
  const safe = [...new Set(users)].filter((u) => GUID.test(u)); if (!safe.length) return null;
  const permissions = ['User.Read.All', 'RoleManagement.ReadWrite.Directory'];
  return scriptCode({ title: 'Remove admin roles from accounts that cannot sign in', kind: 'change', modules: ['Microsoft.Graph.Users', 'Microsoft.Graph.Identity.Governance'], permissions, impact: 'The accounts below lose their admin roles. They are turned off, or were invited and never accepted. The accounts stay.', rollback: 'Give the role again in the Entra admin center. The script prints every role it removes.' }, `${param}${connect(permissions)}
# Delete the lines you do not want to change.
$users = @(
${safe.map((u) => `    '${u}'`).join('\n')}
)
$failed = 0
foreach ($id in $users) {
    try {
        $user = Get-MgUser -UserId $id -Property Id, DisplayName, UserPrincipalName, AccountEnabled, ExternalUserState
        $name = "$($user.DisplayName) ($($user.UserPrincipalName))"
        if ($user.AccountEnabled -ne $false -and $user.ExternalUserState -ne 'PendingAcceptance') { Write-Warning "$name can sign in now, so it was left alone."; continue }
        $assigned = @(Get-MgRoleManagementDirectoryRoleAssignment -Filter "principalId eq '$id'" -All)
    } catch { $failed++; Write-Warning "Account $id could not be read: $($_.Exception.Message)"; continue }
    foreach ($row in $assigned) {
        if (-not $PSCmdlet.ShouldProcess($name, "Remove role $($row.RoleDefinitionId) in scope $($row.DirectoryScopeId)")) { continue }
        try {
            Remove-MgRoleManagementDirectoryRoleAssignment -UnifiedRoleAssignmentId $row.Id -Confirm:$false
            Write-Host "Removed role $($row.RoleDefinitionId) in scope $($row.DirectoryScopeId) from $name"
        } catch { $failed++; Write-Warning "Role $($row.RoleDefinitionId) was not removed from \${name}: $($_.Exception.Message)" }
    }
}
if ($failed) { Write-Warning "$failed failed." }
Write-Host 'Roles that come through a group, and eligible roles in Privileged Identity Management, are not changed.'`);
}

export interface AccountScript { user: string; turnOff: boolean; roles: string[]; groups: { group: string; owner: boolean; member: boolean }[]; /** Also lists what a stranger can have added. */ inspect: boolean }
/** Closes one account. Only GUIDs reach the code. Every step runs on its own, so one failure does not stop the rest. */
export function accountScript(a: AccountScript): string | null {
  if (!GUID.test(a.user)) return null;
  const roles = a.roles.filter((r) => GUID.test(r)), groups = a.groups.filter((g) => GUID.test(g.group)), owns = groups.some((g) => g.owner), bool = (b: boolean) => (b ? '$true' : '$false');
  const permissions = ['User.Read.All', 'User.RevokeSessions.All', ...(a.turnOff ? ['User.EnableDisableAccount.All'] : []), ...(roles.length ? ['RoleManagement.ReadWrite.Directory'] : []), ...(groups.length ? [owns ? 'Group.ReadWrite.All' : 'GroupMember.ReadWrite.All'] : []), ...(a.inspect ? ['UserAuthenticationMethod.Read.All', 'Directory.Read.All'] : [])];
  const modules = ['Microsoft.Graph.Users', 'Microsoft.Graph.Users.Actions', ...(roles.length ? ['Microsoft.Graph.Identity.Governance'] : []), ...(groups.length ? ['Microsoft.Graph.Groups'] : []), ...(a.inspect ? ['Microsoft.Graph.Identity.SignIns'] : [])];
  const parts = [`$userId = '${a.user}'
$user = Get-MgUser -UserId $userId -Property Id, DisplayName, UserPrincipalName
$name = "$($user.DisplayName) ($($user.UserPrincipalName))"
if ((Get-MgContext).Account -eq $user.UserPrincipalName) { throw 'You are signed in with the account you want to close. Use another administrator.' }
$script:failed = 0
function Invoke-Step([string] $What, [scriptblock] $Do) {
    if (-not $PSCmdlet.ShouldProcess($name, $What)) { return }
    try { & $Do | Out-Null; Write-Host "Done: $What" }
    catch { $script:failed++; Write-Warning "Not done: $What. $($_.Exception.Message)" }
}`];
  if (a.turnOff) parts.push(`Invoke-Step 'Turn off the account' { Update-MgUser -UserId $userId -AccountEnabled:$false -Confirm:$false }`);
  parts.push(`Invoke-Step 'End all sessions' { Revoke-MgUserSignInSession -UserId $userId -Confirm:$false }`);
  if (roles.length) parts.push(`# Role definitions to remove. Delete the lines you want to keep.
$roles = @(
${roles.map((r) => `    '${r}'`).join('\n')}
)
$assigned = @()
try { $assigned = @(Get-MgRoleManagementDirectoryRoleAssignment -Filter "principalId eq '$userId'" -All | Where-Object { $_.RoleDefinitionId -in $roles }) }
catch { $script:failed++; Write-Warning "The roles could not be read, so none were removed. $($_.Exception.Message)" }
foreach ($row in $assigned) {
    Invoke-Step "Remove role $($row.RoleDefinitionId) in scope $($row.DirectoryScopeId)" { Remove-MgRoleManagementDirectoryRoleAssignment -UnifiedRoleAssignmentId $row.Id -Confirm:$false }
}`);
  if (groups.length) parts.push(`# Teams and groups to leave. Delete the lines you want to keep.
$groups = @(
${groups.map((g) => `    @{ Group = '${g.group}'; Owner = ${bool(g.owner)}; Member = ${bool(g.member)} }`).join('\n')}
)
foreach ($row in $groups) {
    if ($row.Owner) { Invoke-Step "Remove as owner of group $($row.Group)" { Remove-MgGroupOwnerByRef -GroupId $row.Group -DirectoryObjectId $userId -Confirm:$false } }
    if ($row.Member) { Invoke-Step "Remove as member of group $($row.Group)" { Remove-MgGroupMemberByRef -GroupId $row.Group -DirectoryObjectId $userId -Confirm:$false } }
}`);
  if (a.inspect) parts.push(`# Only reads. Look for anything the person does not recognise.
try {
    Write-Host 'Sign-in methods:'
    Get-MgUserAuthenticationMethod -UserId $userId | ForEach-Object { Write-Host "  $($_.AdditionalProperties['@odata.type'])  $($_.Id)" }
} catch { $script:failed++; Write-Warning "The sign-in methods could not be read. $($_.Exception.Message)" }
try {
    Write-Host 'Applications approved by this account:'
    Get-MgUserOauth2PermissionGrant -UserId $userId -All | ForEach-Object { Write-Host "  $($_.ClientId)  $($_.Scope)" }
} catch { $script:failed++; Write-Warning "The approved applications could not be read. $($_.Exception.Message)" }`);
  parts.push(`if ($script:failed) { Write-Warning "$($script:failed) failed. Read the warnings above and do those by hand." }`);
  return scriptCode({ title: a.inspect ? 'Close an account that may be taken over' : 'Close the account of someone who leaves', kind: 'change', modules, permissions, impact: 'The person can no longer sign in. Sessions can take a few minutes to end.', rollback: 'Turn on the account again, and add back the roles and memberships that the script prints.' }, `${param}${connect(permissions)}\n${parts.join('\n\n')}`);
}

/** Adds a new account to teams and groups. The address is given when it runs. Groups that need an answer first are there as comments. Only GUIDs reach the code. */
export function addMemberScript(give: string[], ask: string[]): string | null {
  const yes = give.filter((g) => GUID.test(g)), later = ask.filter((g) => GUID.test(g)); if (!yes.length && !later.length) return null;
  const permissions = ['GroupMember.ReadWrite.All', 'User.ReadBasic.All'];
  return scriptCode({ title: 'Add a new colleague to teams and groups', kind: 'change', modules: ['Microsoft.Graph.Groups', 'Microsoft.Graph.Users'], permissions, impact: 'The new account becomes a member of the groups below, and can open their files. It gets no roles and does not become an owner.', rollback: 'Run Remove-MgGroupMemberByRef with the IDs that the script prints.' }, `${param.replace('param(', `param(
    # The sign-in address of the new account, for example new.person@example.com
    [Parameter(Mandatory)] [string]$NewUser
`)}${connect(permissions)}
# Remove the # in front of a group when its owner has said yes.
$groups = @(
${[...yes.map((g) => `    '${g}'`), ...later.map((g) => `    # '${g}'`)].join('\n')}
)
$user = Get-MgUser -UserId $NewUser -Property Id, DisplayName, UserPrincipalName, UserType -ErrorAction Stop
if ($user.UserType -eq 'Guest') { throw 'This is a guest. The groups were chosen for a colleague, so nothing was changed.' }
$failed = 0
foreach ($id in $groups) {
    try {
        $group = Get-MgGroup -GroupId $id -Property Id, DisplayName -ErrorAction Stop
        if (-not $PSCmdlet.ShouldProcess("$($user.DisplayName) ($($user.UserPrincipalName))", "Add to $($group.DisplayName)")) { continue }
        New-MgGroupMember -GroupId $id -DirectoryObjectId $user.Id -ErrorAction Stop
        Write-Host "Added $($user.UserPrincipalName) to $($group.DisplayName) (group $id, user $($user.Id))"
    } catch {
        $failed++
        Write-Warning "Not added to group ${'$'}{id}: $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed. Groups with a membership rule must be changed in the rule, and synced groups in your local Active Directory." }`);
}

/** Archives teams, so that they can be read but not changed. Only GUIDs reach the code. */
export function archiveScript(teams: string[]): string | null {
  const safe = teams.filter((x) => GUID.test(x)); if (!safe.length) return null;
  const permissions = ['TeamSettings.ReadWrite.All'];
  return scriptCode({ title: 'Archive teams that nobody uses', kind: 'change', modules: ['Microsoft.Graph.Teams'], permissions, impact: 'Members can read the channels and files, but not write in the channels. Nobody loses access and nothing is deleted.', rollback: 'Run Invoke-MgUnarchiveTeam -TeamId <id> with the IDs that the script prints, or restore the team in the Teams admin center.' }, `${param}${connect(permissions)}
# Ask the owners first, and delete the lines you do not want to change.
$teams = @(
${safe.map((x) => `    '${x}'`).join('\n')}
)
$failed = 0
foreach ($id in $teams) {
    try {
        $team = Get-MgTeam -TeamId $id -ErrorAction Stop
        if ($team.IsArchived) { Write-Host "$($team.DisplayName) is already archived"; continue }
        if (-not $PSCmdlet.ShouldProcess($team.DisplayName, 'Archive the team')) { continue }
        Invoke-MgArchiveTeam -TeamId $id -Confirm:$false -ErrorAction Stop
        Write-Host "Archiving $($team.DisplayName) ($id). It can take a few minutes."
    } catch {
        $failed++
        Write-Warning "Team ${'$'}{id} was not archived: $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed." }`);
}

/** Removes secrets that have run out. Each date is checked again when it runs, so a secret that works is never removed. */
export function expiredSecretsScript(keys: { app: string; key: string }[]): { script: string | null; scripted: number } {
  const safe = keys.filter((k) => GUID.test(k.app) && GUID.test(k.key)); if (!safe.length) return { script: null, scripted: 0 };
  const permissions = ['Application.ReadWrite.All'];
  return { scripted: safe.length, script: scriptCode({ title: 'Remove secrets that have run out', kind: 'change', modules: ['Microsoft.Graph.Applications'], permissions, impact: 'Secrets that have already run out are removed. Nothing can sign in with them, so nothing stops. Secrets that work, and certificates, are left alone.', rollback: 'A removed secret cannot come back, but it did not work. Create a new one if the app needs it.' }, `${param}${connect(permissions)}
$secrets = @(
${safe.map((k) => `    @{ App = '${k.app}'; Key = '${k.key}' }`).join('\n')}
)
$failed = 0
foreach ($row in $secrets) {
    try {
        $app = Get-MgApplication -ApplicationId $row.App -Property Id, DisplayName, PasswordCredentials -ErrorAction Stop
        $secret = @($app.PasswordCredentials) | Where-Object { $_.KeyId -eq $row.Key }
        if (-not $secret) { Write-Host "Secret $($row.Key) in $($app.DisplayName) is already gone"; continue }
        if (-not $secret.EndDateTime -or $secret.EndDateTime.ToUniversalTime() -ge [datetime]::UtcNow) { Write-Warning "Secret $($row.Key) in $($app.DisplayName) has not run out, so it was left alone."; continue }
        if (-not $PSCmdlet.ShouldProcess($app.DisplayName, "Remove secret $($row.Key), which ran out $($secret.EndDateTime.ToString('yyyy-MM-dd'))")) { continue }
        Remove-MgApplicationPassword -ApplicationId $row.App -KeyId $row.Key -Confirm:$false -ErrorAction Stop
        Write-Host "Removed secret $($row.Key) from $($app.DisplayName)"
    } catch {
        $failed++
        Write-Warning "Secret $($row.Key) was not removed: $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed." }`) };
}

/** Takes back licences that are not needed. The account is checked again when it runs, and `keep` is the larger licence that has to stay. */
export function freeLicencesScript(spots: { user: string; sku: string; keep: string | null }[]): { script: string | null; scripted: number } {
  const safe = spots.filter((s) => GUID.test(s.user) && GUID.test(s.sku) && (s.keep === null || GUID.test(s.keep))); if (!safe.length) return { script: null, scripted: 0 };
  const permissions = ['LicenseAssignment.ReadWrite.All', 'User.Read.All'];
  return { scripted: safe.length, script: scriptCode({ title: 'Take back licences that are not needed', kind: 'change', modules: ['Microsoft.Graph.Users', 'Microsoft.Graph.Users.Actions'], permissions, impact: 'The licences below are removed from accounts that are turned off, or that have a larger licence with the same content. Lantern left out licences that hold a mailbox, files or a phone number on their own.', rollback: 'Run Set-MgUserLicense with -AddLicenses and the IDs that the script prints.' }, `${param}${connect(permissions)}
# Keep is the larger licence that the account must still have. Without it, the account must be turned off.
$licences = @(
${safe.map((s) => `    @{ User = '${s.user}'; Sku = '${s.sku}'; Keep = ${s.keep ? `'${s.keep}'` : '$null'} }`).join('\n')}
)
$failed = 0
foreach ($row in $licences) {
    try {
        $user = Get-MgUser -UserId $row.User -Property Id, DisplayName, UserPrincipalName, AccountEnabled, LicenseAssignmentStates -ErrorAction Stop
        $name = "$($user.DisplayName) ($($user.UserPrincipalName))"
        $states = @($user.LicenseAssignmentStates)
        $mine = @($states | Where-Object { $_.SkuId -eq $row.Sku })
        if (-not $mine) { Write-Host "$name no longer has the licence $($row.Sku)"; continue }
        if ($mine | Where-Object { $_.AssignedByGroup }) { Write-Warning "$name gets the licence $($row.Sku) from a group. Change the group instead."; continue }
        if ($row.Keep -and $row.Keep -notin $states.SkuId) { Write-Warning "$name no longer has the larger licence, so nothing was removed."; continue }
        if (-not $row.Keep -and $user.AccountEnabled -ne $false) { Write-Warning "$name is turned on again, so nothing was removed."; continue }
        if (-not $PSCmdlet.ShouldProcess($name, "Remove licence $($row.Sku)")) { continue }
        Set-MgUserLicense -UserId $row.User -AddLicenses @() -RemoveLicenses @($row.Sku) -Confirm:$false -ErrorAction Stop | Out-Null
        Write-Host "Removed licence $($row.Sku) from $name, user $($row.User)"
    } catch {
        $failed++
        Write-Warning "Licence $($row.Sku) was not removed from $($row.User): $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed." }
Write-Host 'You pay for the same number until you lower it in the subscription.'`) };
}

/** Closes an app whose secret has leaked. It only removes secrets when asked to, and lists what is left. */
export function appLeakScript(a: { sp: string; app: string | null; turnOff: boolean }): string | null {
  if (!GUID.test(a.sp) || (a.app !== null && !GUID.test(a.app))) return null;
  const permissions = ['Application.ReadWrite.All', 'AuditLog.Read.All'];
  const parts = [`$spId = '${a.sp}'
$sp = Get-MgServicePrincipal -ServicePrincipalId $spId -Property Id, AppId, DisplayName, AccountEnabled, PasswordCredentials, KeyCredentials
$name = "$($sp.DisplayName) ($spId)"
$failed = 0`];
  if (a.turnOff) parts.push(`if (-not $sp.AccountEnabled) { Write-Host "$name is already off." }
elseif ($PSCmdlet.ShouldProcess($name, 'Turn off sign-in')) {
    try { Update-MgServicePrincipal -ServicePrincipalId $spId -AccountEnabled:$false -Confirm:$false; Write-Host "Turned off $name" }
    catch { $failed++; Write-Warning "$name was not turned off: $($_.Exception.Message)" }
}`);
  if (a.app) parts.push(`$appId = '${a.app}'
if ($RemoveSecrets) {
    foreach ($secret in @((Get-MgApplication -ApplicationId $appId -Property Id, PasswordCredentials).PasswordCredentials | Where-Object { $_ })) {
        if (-not $PSCmdlet.ShouldProcess($name, "Remove secret $($secret.KeyId)")) { continue }
        try { Remove-MgApplicationPassword -ApplicationId $appId -KeyId $secret.KeyId -Confirm:$false; Write-Host "Removed secret $($secret.KeyId)" }
        catch { $failed++; Write-Warning "Secret $($secret.KeyId) was not removed: $($_.Exception.Message)" }
    }
}`);
  parts.push(`# What is left. A date you cannot explain can be the way back in.
$left = @()
${a.app ? `$app = Get-MgApplication -ApplicationId $appId -Property Id, PasswordCredentials, KeyCredentials
$left += @($app.PasswordCredentials | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ Where = 'App registration'; Type = 'Secret'; Added = $_.StartDateTime; Ends = $_.EndDateTime; Id = $_.KeyId } })
$left += @($app.KeyCredentials | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ Where = 'App registration'; Type = 'Certificate'; Added = $_.StartDateTime; Ends = $_.EndDateTime; Id = $_.KeyId } })
try { $left += @(Get-MgApplicationFederatedIdentityCredential -ApplicationId $appId -All | ForEach-Object { [pscustomobject]@{ Where = 'App registration'; Type = 'Federated'; Added = $null; Ends = $null; Id = $_.Id } }) }
catch { $failed++; Write-Warning "Federated credentials could not be read: $($_.Exception.Message)" }
` : ''}$left += @($sp.PasswordCredentials | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ Where = 'Enterprise application'; Type = 'Secret'; Added = $_.StartDateTime; Ends = $_.EndDateTime; Id = $_.KeyId } })
$left += @($sp.KeyCredentials | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ Where = 'Enterprise application'; Type = 'Certificate'; Added = $_.StartDateTime; Ends = $_.EndDateTime; Id = $_.KeyId } })
if ($left) { $left | Sort-Object Added -Descending | Format-Table -AutoSize | Out-String | Write-Host } else { Write-Host 'No secrets or certificates are left.' }`, `# What the app itself has changed in the directory. Mail and files are not in this log.
$since = [datetime]::UtcNow.AddDays(-7).ToString('yyyy-MM-ddTHH:mm:ssZ')
try {
    $done = @(Get-MgAuditLogDirectoryAudit -Filter "activityDateTime ge $since" -All | Where-Object { $_.InitiatedBy.App.ServicePrincipalId -eq $spId })
    if ($done) { $done | Select-Object ActivityDateTime, ActivityDisplayName, Result | Format-Table -AutoSize | Out-String | Write-Host } else { Write-Host 'The app has changed nothing in the directory the last 7 days.' }
} catch { $failed++; Write-Warning "The audit log could not be read: $($_.Exception.Message)" }
if ($failed) { Write-Warning "$failed failed." }`);
  const head = a.app ? param.replace('param()', `param(
    # Also removes every secret on the app registration. They cannot come back.
    [switch] $RemoveSecrets
)`) : param;
  return scriptCode({ title: 'Close an app whose secret has leaked', kind: 'change', modules: ['Microsoft.Graph.Applications', 'Microsoft.Graph.Reports'], permissions, impact: 'The app cannot sign in any more, so whatever uses it stops. Access that is already given can work for about an hour more, sometimes longer.', rollback: 'Run Update-MgServicePrincipal -ServicePrincipalId <id> -AccountEnabled:$true. A removed secret cannot come back, so create a new one.' }, `${head}${connect(permissions)}
${parts.join('\n')}`);
}

/** Turns off accounts from another company, or turns them on again. Every account is checked when it runs: it has to come from outside and have no admin role. Only GUIDs reach the code. */
export function closeOutsideScript(users: string[]): string | null {
  const safe = [...new Set(users)].filter((u) => GUID.test(u)); if (!safe.length) return null;
  const permissions = ['User.Read.All', 'User.EnableDisableAccount.All', 'User.RevokeSessions.All', 'RoleManagement.Read.Directory'], head = param.replace('param()', `param(
    # Turns the accounts on again.
    [switch] $Undo
)`);
  return scriptCode({ title: 'Turn off the accounts of a company you no longer work with', kind: 'change', modules: ['Microsoft.Graph.Users', 'Microsoft.Graph.Users.Actions', 'Microsoft.Graph.Identity.Governance'], permissions, impact: 'The accounts below cannot sign in any more. They stay in their teams, and nothing is deleted. Sessions can take a few minutes to end.', rollback: 'Run the script again with -Undo. It turns on every account in the list.' }, `${head}${connect(permissions)}
# Delete the lines you do not want to change.
$users = @(
${safe.map((u) => `    '${u}'`).join('\n')}
)
$on = [bool]$Undo
$failed = 0
foreach ($id in $users) {
    try {
        $user = Get-MgUser -UserId $id -Property Id, DisplayName, UserPrincipalName, AccountEnabled
        $name = "$($user.DisplayName) ($($user.UserPrincipalName))"
        if ($user.UserPrincipalName -notlike '*#EXT#*') { Write-Warning "$name does not come from outside, so it was left alone."; continue }
        if ($user.AccountEnabled -eq $on) { Write-Host "$name is already $(if ($on) { 'on' } else { 'off' })."; continue }
        if (-not $on -and @(Get-MgRoleManagementDirectoryRoleAssignment -Filter "principalId eq '$id'" -All).Count) { Write-Warning "$name has an admin role, so it was left alone. Take away the role first."; continue }
        if (-not $PSCmdlet.ShouldProcess($name, $(if ($on) { 'Turn on the account' } else { 'Turn off the account' }))) { continue }
        Update-MgUser -UserId $id -AccountEnabled:$on -Confirm:$false
        Write-Host "Turned $(if ($on) { 'on' } else { 'off' }) $name"
        if (-not $on) { Revoke-MgUserSignInSession -UserId $id -Confirm:$false | Out-Null }
    } catch {
        $failed++
        Write-Warning "Account $id was not finished: $($_.Exception.Message)"
    }
}
if ($failed) { Write-Warning "$failed failed." }`);
}

/** Moves one policy a single step: from off to report-only, or from report-only to on. It stops when the policy is not what the assessment saw. */
export function turnOnScript(a: { id: string; from: 'disabled' | 'enabledForReportingButNotEnforced'; /** It can stop an administrator. */ doors: boolean }): string | null {
  if (!GUID.test(a.id)) return null;
  const permissions = ['Policy.Read.All', 'Policy.ReadWrite.ConditionalAccess'], trial = a.from === 'disabled', to = trial ? 'enabledForReportingButNotEnforced' : 'enabled', words = trial ? 'Let it only report' : 'Turn on';
  const guard = a.doors && !trial ? `
if (-not $Undo -and -not $NoException) {
    $users = $policy.Conditions.Users
    if (-not (@($users.ExcludeUsers) + @($users.ExcludeGroups) | Where-Object { $_ -and $_ -ne 'GuestsOrExternalUsers' })) {
        throw 'Nobody is an exception from the policy, so a mistake can lock out every administrator. Leave out an emergency account first, or start with -NoException if you have another way in.'
    }
}` : '';
  const head = param.replace('param()', `param(
    # Puts the policy back to what it was before.
    [switch] $Undo${guard ? `,
    # Goes on also when no account is an exception from the policy.
    [switch] $NoException` : ''}
)`);
  return scriptCode({ title: trial ? 'Let a policy only report' : 'Turn on a policy that only reports', kind: 'change', modules: ['Microsoft.Graph.Identity.SignIns'], permissions, impact: trial ? 'Nobody is stopped. The sign-in log shows what the policy would have done. On phones and Macs, a policy about devices can ask people to choose a certificate.' : 'The policy applies from the next sign-in. People who cannot do what it asks for are stopped.', rollback: 'Run the script again with -Undo. Keep one administrator signed in until you have tried from another browser.' }, `${head}${connect(permissions)}
$policyId = '${a.id}'
$from = if ($Undo) { '${to}' } else { '${a.from}' }
$to = if ($Undo) { '${a.from}' } else { '${to}' }
$policy = Get-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $policyId
$name = "$($policy.DisplayName) ($policyId)"
if ($policy.State -eq $to) { Write-Host "$name is already $to."; return }
if ($policy.State -ne $from) { throw "$name is $($policy.State), not $from. Someone has changed it, so look at it first." }${guard}
if ($PSCmdlet.ShouldProcess($name, $(if ($Undo) { 'Put back' } else { '${words}' }))) {
    Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $policyId -BodyParameter @{ state = $to } -Confirm:$false
    Write-Host "$name is now $((Get-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $policyId).State)."
}`);
}
