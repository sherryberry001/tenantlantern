import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accountPlan, accountScript, type Datasets, leaverPlan, takeover } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), DAYS = 90, GA = '62e90394-69f5-4237-9190-012177145e10', UA = 'fe930be7-5e62-47db-91af-98c3a49a38b1';
const guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, me = `user:${guid(1)}`;
const account = (i: number, x: object = {}) => ({ id: guid(i), displayName: `P${i}`, userPrincipalName: `p${i}@example.com`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: now.toISOString(), ...x });
const group = (i: number, ownerIds: number[], memberIds: number[]) => ({ id: guid(i), displayName: `G${i}`, visibility: 'Private', ownerCount: ownerIds.length, memberCount: memberIds.length, guestIds: [], ownerIds: ownerIds.map(guid), memberIds: memberIds.map(guid), sensitivityLabel: null, isTeam: true });
const role = (id: string, principal: number, roleId: string, roleName: string, principalType = 'user') => ({ id, principalId: guid(principal), principalName: 'x', principalType, roleId, roleName, scope: '/' });
function make(users: object[], groups: object[], roles: object[]): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)), set = (k: 'users' | 'groups' | 'roleAssignments', data: object[]) => { d[k] = { ...d[k], status: 'ok', data } as never; };
  set('users', users); set('groups', groups); set('roleAssignments', roles); return d;
}
const base = () => make([account(1), account(2)], [group(20, [1, 2], [1, 2]), group(21, [1], [1, 2]), group(22, [2], [1])], [role('a', 1, UA, 'User Administrator'), role('b', 2, GA, 'Global Administrator')]);

describe('account plan', () => {
  it('leaves a team alone while nobody else owns it', () => {
    const p = accountPlan(base(), me, 'leave', now, DAYS)!; expect(p.script).toContain(`Group = '${guid(20)}'; Owner = $true; Member = $true`); expect(p.script).toContain(`Group = '${guid(22)}'; Owner = $false; Member = $true`); expect(p.script).not.toContain(guid(21));
    expect(leaverPlan(base(), me)!.steps.find((s) => s.title === 'Remove from teams and groups')!.items.map((i) => [i.name, i.detail])).toEqual([['G20', 'Owner'], ['G22', undefined]]);
    expect(p.byHand[0]).toContain('Choose a new owner for G21'); expect(p.does).toContain('Removes the role User Administrator');
  });
  it('keeps the memberships after a takeover, and lists what a stranger can have added', () => {
    const p = accountPlan(base(), me, 'taken', now, DAYS)!; expect(p.script).not.toContain(guid(20)); expect(p.script).toContain('Get-MgUserAuthenticationMethod'); expect(p.script).toContain('Get-MgUserOauth2PermissionGrant'); expect(p.script).not.toContain('Group.ReadWrite.All');
  });
  it('gives no script that could lock everyone out', () => {
    const d = base(); for (const k of ['leave', 'taken'] as const) expect(accountPlan(d, `user:${guid(2)}`, k, now, DAYS)).toMatchObject({ script: null, blocked: expect.stringContaining('only active Global Administrator') });
    d.roleAssignments.data!.push(role('c', 1, GA, 'Global Administrator') as never); expect(accountPlan(d, `user:${guid(2)}`, 'leave', now, DAYS)!.blocked).toBeNull();
    d.users.data![0]!.accountEnabled = false; expect(accountPlan(d, `user:${guid(2)}`, 'leave', now, DAYS)!.script).toBeNull();
    d.roleAssignments = { ...d.roleAssignments, status: 'forbidden', data: null }; expect(accountPlan(d, me, 'leave', now, DAYS)).toMatchObject({ script: null, blocked: expect.stringContaining('Roles could not be read') });
  });
  it('says what a script cannot do', () => {
    const d = base(); d.users.data![0]!.onPremisesSyncEnabled = true; d.roleAssignments.data = [role('g', 9, UA, 'User Administrator', 'group'), role(`g:${guid(1)}`, 1, UA, 'User Administrator')] as never;
    const p = accountPlan(d, me, 'leave', now, DAYS)!; expect(p.byHand[0]).toContain('local Active Directory first'); expect(p.byHand.join()).toContain('groups that give the role User Administrator'); expect(p.script).not.toContain('RoleManagement');
    d.users.data![0]!.accountEnabled = false; expect(accountPlan(d, me, 'leave', now, DAYS)!.script).not.toContain('AccountEnabled'); expect(accountPlan(d, 'user:nobody', 'leave', now, DAYS)).toBeNull();
  });
  it('puts every step in the checklist, and no names in the code', () => {
    for (const pr of PROFILES) { const d = generateDatasets(pr, now); if (!d.users.data) continue;
      for (const u of d.users.data.slice(0, 25)) for (const k of ['leave', 'taken'] as const) {
        const id = `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`, p = accountPlan(d, id, k, now, DAYS)!, s = (k === 'leave' ? leaverPlan(d, id) : takeover(d, id, now, DAYS))!;
        for (const x of s.steps) { expect(p.text).toContain(x.title); for (const i of x.items) expect(p.text).toContain(i.name); } for (const g of s.gaps) expect(p.text).toContain(g); if (p.script) { expect(p.script).not.toContain(u.displayName); expect(p.script).not.toContain(u.userPrincipalName); }
      } }
    expect(accountScript({ user: "x'; evil", turnOff: true, roles: [], groups: [], inspect: false })).toBeNull(); expect(accountScript({ user: guid(1), turnOff: true, roles: ["'; evil"], groups: [{ group: "'; evil", owner: true, member: true }], inspect: true })).not.toContain('evil');
  });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script does each step, goes on after an error, and changes nothing with -WhatIf', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-plan-')), code = accountScript({ user: guid(1), turnOff: true, roles: [UA], groups: [{ group: guid(20), owner: true, member: true }, { group: guid(22), owner: false, member: true }], inspect: true })!;
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 's.ps1'), code.replace(/^#Requires.*$/gm, ''));
    const fake = (n: string, params: string, body: string) => `function ${n} { [CmdletBinding(SupportsShouldProcess)] param(${params}) ${body} }`;
    writeFileSync(join(dir, 'run.ps1'), [`$global:me = 'admin@example.com'; function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't'; Account = $global:me } }; function Get-MgUser { @{ DisplayName = 'U'; UserPrincipalName = 'u@example.com' } }`,
      fake('Update-MgUser', '$UserId, [switch]$AccountEnabled', 'Write-Host "OFF $UserId $AccountEnabled"'), fake('Revoke-MgUserSignInSession', '$UserId', `throw 'busy'`),
      `function Get-MgRoleManagementDirectoryRoleAssignment { param($Filter, [switch]$All) @{ Id = 'keep'; RoleDefinitionId = '${GA}'; DirectoryScopeId = '/' }, @{ Id = 'drop'; RoleDefinitionId = '${UA}'; DirectoryScopeId = '/' } }`, fake('Remove-MgRoleManagementDirectoryRoleAssignment', '$UnifiedRoleAssignmentId', 'Write-Host "ROLE $UnifiedRoleAssignmentId"'),
      fake('Remove-MgGroupOwnerByRef', '$GroupId, $DirectoryObjectId', 'Write-Host "OWNER $GroupId"'), fake('Remove-MgGroupMemberByRef', '$GroupId, $DirectoryObjectId', 'Write-Host "MEMBER $GroupId"'),
      `function Get-MgUserAuthenticationMethod { param($UserId) @{ Id = 'm1'; AdditionalProperties = @{ '@odata.type' = 'phone' } } }; function Get-MgUserOauth2PermissionGrant { param($UserId, [switch]$All) @{ ClientId = 'app1'; Scope = 'Mail.Read' } }`,
      `'DRY'; & '${dir}/s.ps1' -WhatIf 3>&1; 'REAL'; & '${dir}/s.ps1' -Confirm:$false 3>&1; 'SELF'; $global:me = 'u@example.com'; try { & '${dir}/s.ps1' -Confirm:$false } catch { "STOP $_" }`].join('\n'));
    const [, dry, real, self] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^(?:DRY|REAL|SELF)$/m);
    expect(dry).toContain('What if'); expect(dry).not.toMatch(/OFF|ROLE|OWNER|MEMBER|Done/); expect(dry).toContain('phone  m1');
    expect(real).toContain(`OFF ${guid(1)} False`); expect(real).toContain('Not done: End all sessions. busy'); expect(real).toContain('ROLE drop'); expect(real).not.toContain('ROLE keep'); expect(real).toContain(`OWNER ${guid(20)}`); expect(real).toContain(`MEMBER ${guid(22)}`); expect(real).toContain('app1  Mail.Read'); expect(real).toContain('1 failed');
    expect(self).toContain('STOP You are signed in with the account'); expect(self).not.toMatch(/OFF|ROLE/);
  });
});
