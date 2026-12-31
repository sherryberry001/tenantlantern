import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessChanges, type Datasets, stillThere, type Undo, undoPlan } from '../src/index';

const now = new Date('2026-12-28T09:00:00Z'), demo = () => structuredClone(generateDatasets(PROFILES[0]!, now)), guid = (n: number) => `22222222-2222-4222-a222-22222222222${n}`;
const GA = '62e90394-69f5-4237-9190-012177145e10', evil = "x'; Remove-Item /";
const SETTINGS = { invites: ['adminsAndGuestInviters'], guestLevel: ['2af84b1e-32c8-42b7-82bc-daa82404023b'], consent: ['ManagePermissionGrantsForSelf.microsoft-user-default-low'], sharing: ['externalUserSharingOnly'], oldSignIn: [], securityDefaults: [] };
const role = { kind: 'role', principal: guid(1), type: 'user', role: GA, scope: '/', viaGroup: false } as const;
const SCRIPTED: Undo[] = [
  role, { ...role, type: 'servicePrincipal', role: guid(9), scope: `/administrativeUnits/${guid(8)}` },
  { kind: 'app', app: guid(1), permissions: ['Mail.Send'] }, { kind: 'credential', app: guid(1), keys: [{ id: guid(2), type: 'secret' }] }, { kind: 'policyOff', policy: guid(1) },
  { kind: 'exceptionGroup', group: guid(1), users: [guid(2)] }, { kind: 'groupOpen', group: guid(1) },
  ...Object.entries(SETTINGS).map(([setting, was]) => ({ kind: 'setting', setting, was }) as Undo),
];
const BY_HAND: Undo[] = [
  { ...role, viaGroup: true }, { kind: 'credential', app: guid(1), keys: [{ id: guid(2), type: 'certificate' }] }, { kind: 'policyGone', policy: guid(1) }, { kind: 'policyEdit', policy: guid(1) }, { kind: 'exception', policy: guid(1), users: [guid(2)], groups: [] },
  { kind: 'mfa', user: guid(1) }, ...(['mx', 'dmarc', 'spf'] as const).map((part) => ({ kind: 'mail', domain: 'a.example', part, was: ['old value'] }) as Undo),
];

describe('how to put a change back', () => {
  it('always has steps and a warning, and a script only when it is safe', () => {
    for (const u of [...SCRIPTED, ...BY_HAND]) { const p = undoPlan(u); expect(p.steps.length && p.careful, JSON.stringify(u)).toBeTruthy(); expect(!!p.script, JSON.stringify(u)).toBe(SCRIPTED.includes(u)); if (p.script) { expect(p.script).toContain('SupportsShouldProcess'); expect(p.script).toContain('ShouldProcess('); } }
    expect(undoPlan(BY_HAND.at(-1)!).steps.join()).toContain('old value');
  });
  it('lets no free text into a script', () => {
    const bad: Undo[] = [
      { ...role, principal: evil }, { ...role, role: evil }, { ...role, scope: evil }, { kind: 'app', app: guid(1), permissions: ['Mail.Send', evil] }, { kind: 'app', app: evil, permissions: ['Mail.Send'] }, { kind: 'credential', app: guid(1), keys: [{ id: evil, type: 'secret' }] },
      { kind: 'policyOff', policy: evil }, { kind: 'exceptionGroup', group: guid(1), users: [evil] }, { kind: 'groupOpen', group: evil }, ...(['invites', 'guestLevel', 'consent', 'sharing'] as const).map((setting) => ({ kind: 'setting', setting, was: [evil] }) as Undo),
    ];
    for (const u of bad) expect(undoPlan(u).script, JSON.stringify(u)).toBeNull();
  });
  it('knows whether each change is still there, and says so only when the data was read', () => {
    type Case = [name: string, key: keyof Datasets, edit: (d: Datasets) => void];
    const on = demo().caPolicies.data!.findIndex((p) => p.state === 'enabled'), g = demo().groups.data!.findIndex((x) => x.visibility !== 'Public'), user = demo().users.data![40]!, m = demo().mfaRegistration.data!.findIndex((x) => x.isMfaRegistered), pg = demo().policyGroups.data!.find((x) => demo().caPolicies.data!.some((p) => p.state === 'enabled' && p.excludeGroups.includes(x.id)))!;
    const cases: Case[] = [
      ['Role given', 'roleAssignments', (d) => d.roleAssignments.data!.push({ id: 'n', principalId: user.id, principalName: 'x', principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope: '/' })],
      ['Application got more access', 'servicePrincipals', (d) => d.servicePrincipals.data!.find((s) => s.displayName === 'Invoice Sync')!.applicationPermissions.push('Mail.Send')],
      ['New application credential', 'applications', (d) => d.applications.data![0]!.credentials.push({ keyId: guid(5), type: 'secret', startDateTime: null, endDateTime: '2028-01-01T00:00:00Z' })],
      ['Policy no longer enforced', 'caPolicies', (d) => { d.caPolicies.data![on]!.state = 'disabled'; }],
      ['Policy removed', 'caPolicies', (d) => d.caPolicies.data!.splice(on, 1)],
      ['New exception in a policy', 'caPolicies', (d) => { const p = d.caPolicies.data![on]!; p.excludeUsers = [...p.excludeUsers, user.id]; }],
      ['New exception in a policy', 'policyGroups', (d) => { const x = d.policyGroups.data!.find((y) => y.id === pg.id)!; x.memberIds = [...x.memberIds!, user.id]; }],
      ['Opened to everyone', 'groups', (d) => { d.groups.data![g]!.visibility = 'Public'; }],
      ['No longer has MFA', 'mfaRegistration', (d) => { Object.assign(d.mfaRegistration.data![m]!, { isMfaRegistered: false, isAdmin: true }); }],
      ['Tenant setting changed', 'authorizationPolicy', (d) => { d.authorizationPolicy.data!.permissionGrantPolicies = ['ManagePermissionGrantsForSelf.microsoft-user-default-legacy']; }],
      ['Tenant setting changed', 'sharepointSettings', (d) => { d.sharepointSettings.data!.sharingCapability = 'externalUserAndGuestSharing'; }],
      ['Tenant setting changed', 'securityDefaults', (d) => { d.securityDefaults.data!.isEnabled = false; }],
      ['Mail goes somewhere else', 'mailDomains', (d) => { d.mailDomains.data!.find((x) => x.mx.length)!.mx = ['mx.other.example']; }],
      ['Weaker against fake mail', 'mailDomains', (d) => { d.mailDomains.data![0]!.dmarc = null; }],
    ];
    for (const [what, key, edit] of cases) {
      const before = demo(), after = demo();
      before.authorizationPolicy.data!.permissionGrantPolicies = []; after.authorizationPolicy.data!.permissionGrantPolicies = []; before.sharepointSettings.data!.sharingCapability = after.sharepointSettings.data!.sharingCapability = 'disabled'; before.securityDefaults.data!.isEnabled = after.securityDefaults.data!.isEnabled = true;
      for (const d of [before, after]) d.mailDomains.data![0]!.dmarc = { record: 'v=DMARC1; p=reject', on: d.mailDomains.data![0]!.domain };
      edit(after);
      const c = accessChanges(before, after).changes.find((x) => x.what === what && x.undo), label = `${what} ${key}`; expect(c, label).toBeTruthy(); expect(c!.priority).toBe('high');
      expect(stillThere(c!.undo!, after), label).toBe(true); expect(stillThere(c!.undo!, before), label).toBe(false);
      for (const status of ['forbidden', 'error', 'not_collected'] as const) { const d = structuredClone(after); Object.assign(d[key]!, { status, data: null }); expect(stillThere(c!.undo!, d), `${label} ${status}`).toBeNull(); }
      expect(JSON.stringify(c!.undo)).not.toContain(user.displayName);
    }
  });
  it('never calls something gone from a list that was cut', () => {
    const d = demo(); for (const k of ['roleAssignments', 'servicePrincipals', 'applications', 'groups', 'caPolicies', 'mfaRegistration'] as const) Object.assign(d[k], { status: 'partial', data: [] });
    for (const u of [role, SCRIPTED[2]!, SCRIPTED[3]!, SCRIPTED[4]!, SCRIPTED[6]!, BY_HAND[4]!, { kind: 'mfa', user: guid(1) } as Undo]) expect(stillThere(u, d), u.kind).toBeNull();
  });
  it('only changes with high priority have a plan, and the demo has some', () => {
    const r = accessChanges(generateDatasets(PROFILES[0]!, new Date(now.getTime() - 30 * 86_400_000), 5), demo()).changes;
    expect(r.filter((c) => c.priority === 'high' && c.undo).length).toBeGreaterThan(1); expect(r.filter((c) => c.priority !== 'high' && c.undo)).toEqual([]); for (const c of r.filter((x) => x.priority === 'high')) expect(c.undo, c.what).toBeTruthy();
  });
});

describe.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the scripts', () => {
  // The cmdlets are replaced, so this never leaves the computer.
  const run = (u: Undo, fakes: string, args = '') => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-undo-')); writeFileSync(join(dir, 's.ps1'), undoPlan(u).script!.replace(/^#Requires.*$/gm, ''));
    writeFileSync(join(dir, 'run.ps1'), `function Connect-MgGraph {}; function Connect-SPOService {}; function Get-MgContext { @{ TenantId = 't'; Account = 'me@a.example' } }\n${fakes}\n'DRY'; try { & '${dir}/s.ps1' ${args} -WhatIf 3>&1 } catch { "STOP $_" }; 'REAL'; try { & '${dir}/s.ps1' ${args} -Confirm:$false 3>&1 } catch { "STOP $_" }`);
    const [dry, real] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split('REAL'); expect(dry).not.toMatch(/GONE|SET/); return { dry: dry!, real: real! };
  };
  const roles = (others: string) => `function Get-MgUser { @{ DisplayName = 'U'; UserPrincipalName = 'u@a.example' } }
function Get-MgRoleManagementDirectoryRoleAssignment { param($Filter, [switch] $All) if ($Filter -like 'principalId*') { @{ Id = 'A'; PrincipalId = '${guid(1)}'; RoleDefinitionId = '${GA}'; DirectoryScopeId = '/' }, @{ Id = 'B'; PrincipalId = '${guid(1)}'; RoleDefinitionId = 'other'; DirectoryScopeId = '/' } } else { @{ PrincipalId = '${guid(1)}' }${others} } }
function Remove-MgRoleManagementDirectoryRoleAssignment { [CmdletBinding(SupportsShouldProcess)] param($UnifiedRoleAssignmentId) "GONE $UnifiedRoleAssignmentId" }`;
  it('parse as PowerShell', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-parse-')); SCRIPTED.forEach((u, i) => writeFileSync(join(dir, `${i}.ps1`), undoPlan(u).script!));
    expect(execFileSync('pwsh', ['-NoProfile', '-Command', `Get-ChildItem '${dir}' | ForEach-Object { $e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($_.FullName, [ref]$null, [ref]$e); $e | ForEach-Object { "$($_.Extent.File): $($_.Message)" } }; 'done'`]).toString().trim()).toBe('done');
  });
  it('take back one role, and never the last Global Administrator', { timeout: 60_000 }, () => {
    const r = run(role, roles(", @{ PrincipalId = 'x' }")); expect(r.dry).toContain('What if'); expect(r.real.match(/GONE \w+/g)).toEqual(['GONE A']);
    const last = run(role, roles('')); expect(last.real).toContain('STOP Nobody else is Global Administrator'); expect(last.real).not.toContain('GONE');
    expect(run(role, roles(", @{ PrincipalId = 'x' }").replace('u@a.example', 'me@a.example')).real).toContain('STOP This is the account you are signed in with');
  });
  it('take back only the new permission, and only in the APIs that Lantern reads', { timeout: 60_000 }, () => {
    const r = run({ kind: 'app', app: guid(1), permissions: ['Mail.Send'] }, `function Get-MgServicePrincipal { param($ServicePrincipalId, $Property) switch ($ServicePrincipalId) { 'graph' { @{ AppId = '00000003-0000-0000-c000-000000000000'; DisplayName = 'Graph'; AppRoles = @(@{ Id = 'r1'; Value = 'Mail.Send' }, @{ Id = 'r2'; Value = 'User.Read.All' }) } } 'own' { @{ AppId = 'own'; DisplayName = 'Own'; AppRoles = @(@{ Id = 'r1'; Value = 'Mail.Send' }) } } default { @{ DisplayName = 'App' } } } }
function Get-MgServicePrincipalAppRoleAssignment { @{ Id = 'one'; ResourceId = 'graph'; AppRoleId = 'r1' }, @{ Id = 'two'; ResourceId = 'graph'; AppRoleId = 'r2' }, @{ Id = 'three'; ResourceId = 'own'; AppRoleId = 'r1' } }
function Remove-MgServicePrincipalAppRoleAssignment { [CmdletBinding(SupportsShouldProcess)] param($ServicePrincipalId, $AppRoleAssignmentId) "GONE $AppRoleAssignmentId" }`);
    expect(r.dry).toContain('Remove Mail.Send in Graph'); expect(r.real.match(/GONE \w+/g)).toEqual(['GONE one']);
  });
  it('remove the new secret and warn when the app has no other', { timeout: 60_000 }, () => {
    const u: Undo = { kind: 'credential', app: guid(1), keys: [{ id: guid(2), type: 'secret' }, { id: guid(3), type: 'secret' }] }, fakes = (more: string) => `function Get-MgApplication { @{ DisplayName = 'App'; PasswordCredentials = @(@{ KeyId = '${guid(2)}' }${more}); KeyCredentials = @() } }
function Remove-MgApplicationPassword { [CmdletBinding(SupportsShouldProcess)] param($ApplicationId, $KeyId) "GONE $KeyId" }`;
    const r = run(u, fakes(", @{ KeyId = 'old' }")); expect(r.dry).toContain('What if'); expect(r.real.match(/GONE .*/g)).toEqual([`GONE ${guid(2)}`]); expect(r.real).toContain(`Secret ${guid(3)} is already gone`); expect(r.real).not.toContain('no other credential'); expect(run(u, fakes('')).real).toContain('no other credential');
  });
  it('turn on a policy, and leave one that is on', { timeout: 60_000 }, () => {
    const fakes = (state: string) => `function Get-MgIdentityConditionalAccessPolicy { @{ DisplayName = 'P'; State = '${state}' } }; function Update-MgIdentityConditionalAccessPolicy { [CmdletBinding(SupportsShouldProcess)] param($ConditionalAccessPolicyId, $State) "SET $State" }`, u: Undo = { kind: 'policyOff', policy: guid(1) };
    const r = run(u, fakes('disabled')); expect(r.dry).toContain('What if'); expect(r.real).toContain('SET enabled'); expect(run(u, fakes('enabled')).real).not.toContain('SET');
  });
  it('set back settings without touching the rest', { timeout: 60_000 }, () => {
    const fakes = `function Get-MgPolicyAuthorizationPolicy { [pscustomobject]@{ AllowInvitesFrom = 'everyone'; GuestUserRoleId = 'g'; DefaultUserRolePermissions = [pscustomobject]@{ PermissionGrantPoliciesAssigned = @('ManagePermissionGrantsForSelf.microsoft-user-default-legacy', 'ManagePermissionGrantsForOwnedResource.keep') } } }
function Update-MgPolicyAuthorizationPolicy { [CmdletBinding(SupportsShouldProcess)] param($AllowInvitesFrom, $GuestUserRoleId, $DefaultUserRolePermissions) "SET [$AllowInvitesFrom][$GuestUserRoleId][$($DefaultUserRolePermissions.permissionGrantPoliciesAssigned -join '+')]" }
function Get-SPOTenant { @{ SharingCapability = 'x' } }; function Set-SPOTenant { param($SharingCapability, $LegacyAuthProtocolsEnabled) "SET $SharingCapability$LegacyAuthProtocolsEnabled" }`;
    const set = (setting: keyof typeof SETTINGS, was: string[], args = '') => run({ kind: 'setting', setting, was }, fakes, args).real.match(/SET .*/)?.[0], admin = "-AdminUrl 'https://a-admin.sharepoint.com'";
    expect(set('invites', ['none'])).toBe('SET [none][][]'); expect(set('consent', SETTINGS.consent)).toBe('SET [][][ManagePermissionGrantsForOwnedResource.keep+ManagePermissionGrantsForSelf.microsoft-user-default-low]'); expect(set('consent', [])).toBe('SET [][][ManagePermissionGrantsForOwnedResource.keep]');
    expect(set('sharing', ['disabled'], admin)).toBe('SET Disabled'); expect(set('oldSignIn', [], admin)).toBe('SET False');
  });
  it('turn on security defaults only without Conditional Access', { timeout: 60_000 }, () => {
    const fakes = (state: string) => `function Get-MgIdentityConditionalAccessPolicy { param([switch] $All) @{ State = '${state}' } }; function Update-MgPolicyIdentitySecurityDefaultEnforcementPolicy { [CmdletBinding(SupportsShouldProcess)] param([switch] $IsEnabled) "SET $IsEnabled" }`, u: Undo = { kind: 'setting', setting: 'securityDefaults', was: [] };
    expect(run(u, fakes('disabled')).real).toContain('SET True'); const r = run(u, fakes('enabled')); expect(r.real).toContain('STOP 1 Conditional Access policies are on'); expect(r.real).not.toContain('SET');
  });
});
