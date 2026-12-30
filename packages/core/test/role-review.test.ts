import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type AccountKind, type Datasets, deadRolesScript, roleReview, withKinds } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString(), guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const GA = '62e90394-69f5-4237-9190-012177145e10', EX = '29232cdf-9323-42fd-ade2-1d097af3e4de', READER = '88d8e3e3-8f55-4a1e-953a-9b9898b8876b', SYNC = 'd29b2b05-8046-44ba-8758-1e26182fcf32', NAMES: Record<string, string> = { [GA]: 'Global Administrator', [EX]: 'Exchange Administrator', [READER]: 'Directory Readers', [SYNC]: 'Directory Synchronization Accounts' };
const person = (i: number, x: object = {}) => ({ id: guid(i), displayName: `P${i}`, userPrincipalName: `p${i}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(400), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1), ...x });
const role = (i: number, roleId = GA, x: object = {}) => ({ id: `r${i}-${roleId}`, principalId: guid(i), principalName: `P${i}`, principalType: 'user', roleId, roleName: NAMES[roleId], scope: '/', ...x });
function make(users: object[], roles: object[], kinds?: Record<string, AccountKind>): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({ users, roleAssignments: roles, caPolicies: [], groups: [], skus: [{ skuId: 'mail', skuPartNumber: 'E3', enabled: 9, consumed: 1, servicePlans: ['EXCHANGE_S_ENTERPRISE'] }, { skuId: 'free', skuPartNumber: 'FLOW_FREE', enabled: 9, consumed: 1, servicePlans: ['FLOW_P2_VIRAL', 'EXCHANGE_S_FOUNDATION'] }] })) d[k] = { ...d[k], status: 'ok', data };
  return withKinds(d as unknown as Datasets, kinds);
}
const ask = (...p: Parameters<typeof make>) => roleReview(make(...p), now, 90)!, advice = (r: ReturnType<typeof ask>) => Object.fromEntries(r.rows.map((x) => [x.name, x.advice]));

describe('admin role review', () => {
  it('gives one piece of advice for each administrator, the most urgent first', () => {
    const r = ask([person(1, { accountEnabled: false }), person(2, { userType: 'Guest', externalUserState: 'PendingAcceptance', lastSignIn: null }), person(3, { userType: 'Guest', externalUserState: 'Accepted' }), person(4, { lastSignIn: ago(200) }), person(5), person(6, { assignedSkuIds: ['mail'] }), person(7, { assignedSkuIds: ['free'] }), person(8), person(9)],
      [role(1), role(2), role(3, EX), role(4, EX), role(5), role(5, EX), role(6), role(7), role(8, READER), role(9, EX), role(9, SYNC)]);
    expect(advice(r)).toEqual({ P1: 'Remove now', P2: 'Remove now', P3: 'Ask first', P4: 'Ask first', P5: 'Smaller role', P6: 'Own admin account', P7: 'Nothing to do', P9: 'Nothing to do' });
    expect(r.rows.slice(0, 2).map((x) => x.name).sort()).toEqual(['P1', 'P2']); expect(r).toMatchObject({ globals: 5, scripted: 2 }); for (const x of r.rows) expect(x.why).not.toMatch(/[—!]|undefined|null/);
    expect(r.rows.find((x) => x.name === 'P2')!.why).toContain('Invited 400 days ago'); expect(r.rows.find((x) => x.name === 'P5')!.why).toContain('Is also Exchange Administrator');
  });
  it('does not call a role in one part of the tenant a replacement for Global Administrator', () => expect(advice(ask([person(1)], [role(1), role(1, EX, { scope: '/administrativeUnits/x' })]))).toEqual({ P1: 'Nothing to do' }));
  it('leaves emergency accounts alone, and never puts them in the script', () => {
    const off = ask([person(1, { accountEnabled: false })], [role(1)], { [guid(1)]: 'emergency' }); expect(advice(off)).toEqual({ P1: 'Emergency' }); expect(off.script).toBeNull();
    expect(advice(ask([person(1, { lastSignIn: null }), person(2, { displayName: 'Break glass' })], [role(1), role(2)]))).toEqual({ P1: 'Emergency', 'Break glass': 'Emergency' });
  });
  it('sends people to the group when the role comes through one', () => {
    const g = { id: 'g1', principalId: guid(90), principalName: 'Helpdesk admins', principalType: 'group', roleId: EX, roleName: NAMES[EX], scope: '/' }, r = ask([person(1, { accountEnabled: false })], [g, role(1, EX, { id: `g1:${guid(1)}` })]);
    expect(r.rows[0]).toMatchObject({ advice: 'Remove now' }); expect(r.rows[0]!.why).toContain('take the person out of that group'); expect(r.script).toBeNull();
  });
  it('is not complete without the data, and says so', () => {
    const d = make([person(1)], [role(1)]); d.roleAssignments = { ...d.roleAssignments, status: 'partial' }; expect(roleReview(d, now, 90)!.gaps.join()).toContain('admin roles'); d.roleAssignments = { ...d.roleAssignments, status: 'forbidden', data: null }; expect(roleReview(d, now, 90)).toBeNull();
  });
  it('lets only account IDs into the script', () => { expect(deadRolesScript(["x'; evil"])).toBeNull(); const s = deadRolesScript([guid(1), "x'; evil", guid(1)])!; expect(s).not.toContain('evil'); expect(s.split(guid(1))).toHaveLength(2); });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script spares an account that can sign in, and changes nothing with -WhatIf', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-roles-'));
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 's.ps1'), deadRolesScript([1, 2, 3, 4].map(guid))!.replace(/^#Requires.*$/gm, ''));
    writeFileSync(join(dir, 'run.ps1'), `function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }
function Get-MgUser { param($UserId, $Property) if ($UserId -like '*4') { throw 'gone' }; @{ DisplayName = 'U'; UserPrincipalName = $UserId; AccountEnabled = -not ($UserId -like '*1'); ExternalUserState = $(if ($UserId -like '*2') { 'PendingAcceptance' }) } }
function Get-MgRoleManagementDirectoryRoleAssignment { param($Filter, [switch] $All) $who = $Filter.Split("'")[1]; @{ Id = "A-$who"; RoleDefinitionId = 'ga'; DirectoryScopeId = '/' }; if ($who -like '*1') { @{ Id = 'BAD'; RoleDefinitionId = 'ex'; DirectoryScopeId = '/' } } }
function Remove-MgRoleManagementDirectoryRoleAssignment { [CmdletBinding(SupportsShouldProcess)] param($UnifiedRoleAssignmentId) if ($UnifiedRoleAssignmentId -eq 'BAD') { throw 'pim' }; "GONE $UnifiedRoleAssignmentId" }
'DRY'; & '${dir}/s.ps1' -WhatIf 3>&1; 'REAL'; & '${dir}/s.ps1' -Confirm:$false 3>&1`);
    const [dry, real] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split('REAL'); expect(dry).toContain('What if'); expect(dry).not.toMatch(/GONE|Removed/);
    expect(real).toContain(`GONE A-${guid(1)}`); expect(real).toContain(`GONE A-${guid(2)}`); expect(real).not.toContain(`GONE A-${guid(3)}`); expect(real).toContain('can sign in now'); expect(real).toContain('could not be read: gone'); expect(real).toMatch(/was not removed from U \(.*\): pim/); expect(real).toContain('2 failed');
  });
});
