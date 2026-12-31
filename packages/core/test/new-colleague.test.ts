import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { addMemberScript, type Datasets, newColleague, newSummary } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, base = generateDatasets(PROFILES[1]!, now);
const user = (i: number, x = {}) => ({ id: guid(i), displayName: `Person ${String.fromCharCode(64 + i)}`, userPrincipalName: `p${i}@northfield.example`, userType: 'Member' as const, accountEnabled: true, createdDateTime: '2024-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const group = (i: number, name: string, members: number[], x = {}) => ({ id: guid(100 + i), displayName: name, visibility: 'Private' as const, ownerCount: 1, memberCount: members.length, guestIds: [], memberIds: members.map(guid), ownerIds: [guid(9)], sensitivityLabel: null, isTeam: true, ...x });
/** 1 is the one to start from. 2, 3 and 4 do the same job. 10 to 20 do something else. */
const data = (extra: ReturnType<typeof group>[] = [], x: Partial<Record<keyof Datasets, unknown>> = {}): Datasets => ({ ...base,
  users: { ...base.users, status: 'ok', data: Array.from({ length: 20 }, (_, i) => user(i + 1)) }, groups: { ...base.groups, status: 'ok', data: [group(1, 'Welders', [1, 2, 3, 4]), group(2, 'Workshop', [1, 2, 3, 4]), group(3, 'Tools', [1, 2, 3]), group(4, 'Old project', [1, 12]), group(5, 'Everyone here', Array.from({ length: 18 }, (_, i) => i + 1)), group(6, 'Canteen', [10, 11, 12]), ...extra] },
  roleAssignments: { ...base.roleAssignments, status: 'ok', data: [] }, caPolicies: { ...base.caPolicies, status: 'ok', data: [] }, policyGroups: { ...base.policyGroups, status: 'ok', data: [] }, ...x } as Datasets);
const of = (d: Datasets) => newColleague(d, guid(1), now, 90)!, advice = (d: Datasets) => Object.fromEntries(of(d).rows.map((r) => [r.name, r.advice]));
const policy = (x = {}) => ({ ...base.caPolicies.data![0]!, displayName: 'MFA', state: 'enabled', excludeUsers: [], excludeGroups: [], ...x });

describe('a new colleague', () => {
  it('compares with the people who do the same job, not with everyone', () => {
    const c = of(data()); expect(c.peers.map((p) => p.name)).toEqual(['Person B', 'Person C', 'Person D']);
    expect(advice(data())).toEqual({ 'Everyone here': 'Give', Tools: 'Give', Welders: 'Give', Workshop: 'Give', 'Old project': 'Ask the owner' }); expect(c.rows.find((r) => r.name === 'Old project')).toMatchObject({ why: '0 of 3 similar colleagues are in it', owners: ['Person I'] }); expect(newSummary(c)).toBe('4 teams and groups to add, 1 to ask about and 0 not to copy.');
  });
  it('asks about sensitive teams, also when everyone with the job is in them', () => { const a = advice(data([group(7, 'Payroll', [1, 2, 3, 4]), group(8, 'Plans', [1, 2, 3, 4], { sensitivityLabel: 'Highly Confidential' })])); expect([a.Payroll, a.Plans]).toEqual(['Ask the owner', 'Ask the owner']); });
  it('never copies roles, groups that give a role, or exceptions', () => {
    const role = (principalId: string, principalType: string) => ({ id: principalId + principalType, principalId, principalName: 'x', principalType, roleId: principalType, roleName: `Role ${principalType}`, scope: '/' });
    const d = data([group(7, 'Helpers', [1, 2, 3, 4]), group(8, 'Travellers', [1, 2, 3, 4])], { roleAssignments: { status: 'ok', data: [role(guid(1), 'user'), role(guid(107), 'group')] }, caPolicies: { status: 'ok', data: [policy({ excludeGroups: [guid(108), guid(200)], excludeUsers: [guid(1)] })] }, policyGroups: { status: 'ok', data: [{ id: guid(200), displayName: 'No MFA', memberIds: [guid(1)] }] } }), a = advice(d);
    for (const x of ['Helpers', 'Travellers', 'No MFA', 'Role user', 'Exception from sign-in policies']) expect(a[x], x).toBe('Do not copy'); const s = of(d).script!; for (const i of [107, 108, 200]) expect(s).not.toContain(guid(i)); expect(s).toContain(guid(101));
    expect(advice(data([group(8, 'Travellers', [1, 2, 3, 4])], { caPolicies: { status: 'ok', data: [policy({ state: 'disabled', excludeGroups: [guid(108)] })] } })).Travellers).toBe('Give');
  });
  it('gives no script when it cannot see what a group gives', () => { for (const k of ['roleAssignments', 'caPolicies', 'policyGroups']) { const c = of(data([], { [k]: { status: 'forbidden', data: null } })); expect(c.script, k).toBeNull(); expect(c.blocked).toContain('could not be read'); expect(c.gaps.join()).toContain('gives more than it seems'); } });
  it('leaves more to ask about when nobody is similar', () => { const d = data(); d.groups.data = [group(1, 'Alone', [1]), group(5, 'Everyone here', Array.from({ length: 18 }, (_, i) => i + 1))]; const c = of(d); expect(c.peers).toEqual([]); expect(c.rows.map((r) => [r.name, r.advice])).toEqual([['Everyone here', 'Give'], ['Alone', 'Ask the owner']]); expect(c.rows[1]!.why).toBe('No other active colleague is in it'); d.groups.data = []; expect(of(d)).toMatchObject({ rows: [], script: null, blocked: null }); });
  it('does not start from a guest, a marked account or missing data', () => {
    const d = data(); d.users.data![0]!.userType = 'Guest'; expect(newColleague(d, guid(1), now, 90)).toBeNull(); const k = data(); k.users.data![0]!.kind = 'shared'; expect(newColleague(k, guid(1), now, 90)).toBeNull();
    for (const x of ['users', 'groups'] as const) expect(newColleague(data([], { [x]: { status: 'error', data: null } }), guid(1), now, 90)).toBeNull(); expect(newColleague(data(), guid(99), now, 90)).toBeNull();
  });
  it('writes to each owner once, in both languages', () => { const d = data([group(7, 'Payroll', [1, 2])]), en = newColleague(d, guid(1), now, 90)!, sv = newColleague(d, guid(1), now, 90, 'sv')!; expect(en.asks).toHaveLength(1); expect(en.asks[0]!.teams).toEqual(['Old project', 'Payroll']); expect(en.asks[0]!.message).toContain('same work as Person A'); expect(sv.asks[0]!.message).toContain('börjar hos oss'); expect(en.text).toContain('[ ] Payroll (Person I)'); });
  it('only lets ids into the script', () => { expect(addMemberScript(["'; evil"], [])).toBeNull(); expect(addMemberScript([guid(1)], ["'; evil"])).not.toContain('evil'); });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script adds only what is agreed, goes on after an error, stops for a guest, and changes nothing with -WhatIf', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-new-')); writeFileSync(join(dir, 's.ps1'), addMemberScript([guid(1), guid(2)], [guid(3)])!.replace(/^#Requires.*$/gm, ''));
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 'run.ps1'), [`$global:type = 'Member'; function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }; function Get-MgUser { [CmdletBinding()] param($UserId, $Property) @{ Id = 'new'; DisplayName = 'N'; UserPrincipalName = $UserId; UserType = $global:type } }; function Get-MgGroup { [CmdletBinding()] param($GroupId, $Property) if ($GroupId -like '*1') { throw 'gone' }; @{ DisplayName = "G$GroupId" } }`,
      'function New-MgGroupMember { [CmdletBinding()] param($GroupId, $DirectoryObjectId) Write-Host "ADD $GroupId $DirectoryObjectId" }',
      `'DRY'; & '${dir}/s.ps1' -NewUser n@x.example -WhatIf 3>&1; 'REAL'; & '${dir}/s.ps1' -NewUser n@x.example -Confirm:$false 3>&1; 'GUEST'; $global:type = 'Guest'; try { & '${dir}/s.ps1' -NewUser g@x.example -Confirm:$false } catch { "STOP $_" }`].join('\n'));
    const [, dry, real, guest] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^(?:DRY|REAL|GUEST)$/m);
    expect(dry).toContain('What if'); expect(dry).not.toContain('ADD'); expect(real).toContain(`ADD ${guid(2)} new`); expect(real).not.toContain(`ADD ${guid(3)}`); expect(real).toContain('1 failed'); expect(guest).toContain('STOP This is a guest'); expect(guest).not.toContain('ADD');
  });
});
