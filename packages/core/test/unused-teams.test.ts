import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { archiveScript, type Datasets, DEFAULT_SETTINGS, questionsByPerson, unusedTeams } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, base = generateDatasets(PROFILES[1]!, now);
const user = (i: number, x = {}) => ({ id: guid(i), displayName: `Person ${i}`, userPrincipalName: `p${i}@northfield.example`, userType: 'Member' as const, accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
type Row = { name: string; group?: string | null; team?: string | null; files?: number; isTeam?: boolean; created?: string; owners?: number[]; missing?: true };
const data = (rows: Row[], x: Partial<Record<keyof Datasets, unknown>> = {}): Datasets => ({ ...base, users: { ...base.users, status: 'ok', data: [user(1), user(2), user(3, { accountEnabled: false })] },
  groups: { ...base.groups, status: 'ok', data: rows.map((r, i) => ({ id: guid(100 + i), displayName: r.name, visibility: 'Private', ownerCount: 1, memberCount: 3, guestIds: [], memberIds: [guid(1)], ownerIds: (r.owners ?? [1]).map(guid), sensitivityLabel: null, isTeam: r.isTeam ?? true, ...(r.created === '' ? {} : { created: r.created ?? '2020-01-01T00:00:00Z' }) })) },
  groupActivity: { ...base.groupActivity, status: 'ok', data: rows.flatMap((r, i) => (r.missing ? [] : [{ id: guid(100 + i), group: r.group === undefined ? '2022-03-08' : r.group, ...(r.isTeam === false ? {} : { team: r.team ?? null }), files: r.files ?? 5, storageBytes: 1000 }])) },
  roleAssignments: { ...base.roleAssignments, status: 'ok', data: [] }, caPolicies: { ...base.caPolicies, status: 'ok', data: [] }, ...x } as Datasets);
const of = (rows: Row[], x = {}) => unusedTeams(data(rows, x), now, DEFAULT_SETTINGS)!, advice = (r: Row, x = {}) => of([r], x).rows[0]?.advice ?? null;

describe('teams that nobody uses', () => {
  it('needs both reports to be quiet', () => {
    expect(advice({ name: 'A' })).toBe('Archive'); expect(advice({ name: 'A', team: '2026-12-01' })).toBeNull(); expect(advice({ name: 'A', group: '2026-12-01' })).toBeNull(); expect(advice({ name: 'A', group: null, team: '2022-01-01' })).toBe('Archive');
    expect(of([{ name: 'A' }]).rows[0]).toMatchObject({ why: 'Last used 4 years ago', last: '2022-03-08', owners: ['Person 1'] });
  });
  it('gives advice that fits what it is', () => {
    expect(advice({ name: 'A', files: 0 })).toBe('Probably empty'); expect(advice({ name: 'A', isTeam: false })).toBe('Ask the owner'); expect(advice({ name: 'Group for Answers in Viva Engage – DO NOT DELETE 1', isTeam: false, group: null })).toBe('Leave alone');
    expect(advice({ name: 'All Company', isTeam: false, files: 0 })).toBe('Leave alone'); expect(advice({ name: 'All Company Picnic', files: 0 })).toBe('Probably empty');
    expect(of([{ name: 'Sales' }, { name: 'sales ', team: '2026-12-01' }]).rows[0]!.why).toContain('Another one has the same name');
  });
  it('leaves groups that a policy or a role uses alone', () => {
    const p = { ...base.caPolicies.data![0]!, displayName: 'MFA', includeGroups: [], excludeGroups: [guid(100)] }; expect(of([{ name: 'A', files: 0 }], { caPolicies: { status: 'ok', data: [p] } })).toMatchObject({ rows: [{ advice: 'Leave alone', why: 'Used by the sign-in policy MFA' }], asks: [], script: null, storageBytes: 0 });
    expect(advice({ name: 'A' }, { roleAssignments: { status: 'ok', data: [{ id: 'r', principalId: guid(100), principalName: 'A', principalType: 'group', roleId: 'x', roleName: 'Reader', scope: '/' }] } })).toBe('Leave alone');
  });
  it('does not judge what is new or not in the reports', () => {
    expect(of([{ name: 'New', created: '2026-12-01T00:00:00Z', group: null }])).toMatchObject({ rows: [], unknown: 0 }); expect(of([{ name: 'A', missing: true }])).toMatchObject({ rows: [], unknown: 1, gaps: [expect.stringContaining('not judged')] }); expect(of([{ name: 'A', group: null, created: '' }]).unknown).toBe(1);
    const d = data([{ name: 'T' }, { name: 'G', isTeam: false }]); for (const a of d.groupActivity.data!) delete a.team; d.groupActivity.status = 'partial'; const x = unusedTeams(d, now, DEFAULT_SETTINGS)!; expect(x.rows.map((r) => r.name)).toEqual(['G']); expect(x.gaps[0]).toContain('Chat and meetings');
    for (const k of ['groups', 'groupActivity']) expect(unusedTeams(data([], { [k]: { status: 'forbidden', data: null } }), now, DEFAULT_SETTINGS)).toBeNull(); expect(unusedTeams({ ...data([]), groupActivity: undefined } as never, now, DEFAULT_SETTINGS)).toBeNull();
  });
  it('asks one active owner, also in the message with everything', () => {
    const rows = [{ name: 'B', owners: [3, 2, 1] }, { name: 'A' }, { name: 'C', owners: [3] }], x = of(rows); expect(x.asks).toHaveLength(1); expect(x.asks[0]!.teams).toEqual(['A', 'B']); expect(x.asks[0]!.message).toContain('- A, last used 8 March 2022'); expect(unusedTeams(data(rows), now, DEFAULT_SETTINGS, 'sv')!.asks[0]!.message).toContain('- A, senast använt 8 mars 2022');
    const q = questionsByPerson(data(rows), now, 90).people[0]!; expect(q.questions.some((y) => y.key === 'tidy')).toBe(true); expect(q.message).toContain('TEAMS THAT NOBODY USES'); expect(questionsByPerson(data(rows), now, 90, 'en', {}, { inactiveSiteDays: 1095 * 3 }).people.flatMap((p) => p.questions).some((y) => y.key === 'tidy')).toBe(false);
  });
  it('archives teams only', () => { const x = of([{ name: 'T' }, { name: 'G', isTeam: false }, { name: 'E', files: 0 }]); expect(x.scripted).toBe(2); expect(x.script).not.toContain(guid(101)); expect(archiveScript(["'; evil"])).toBeNull(); });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script skips what is archived, goes on after an error, and changes nothing with -WhatIf', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-tidy-')); writeFileSync(join(dir, 's.ps1'), archiveScript([guid(1), guid(2), guid(3)])!.replace(/^#Requires.*$/gm, ''));
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 'run.ps1'), [`function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }; function Get-MgTeam { [CmdletBinding()] param($TeamId) if ($TeamId -like '*1') { throw 'gone' }; @{ DisplayName = "T$TeamId"; IsArchived = $TeamId -like '*2' } }`,
      'function Invoke-MgArchiveTeam { [CmdletBinding(SupportsShouldProcess)] param($TeamId) Write-Host "ARCHIVE $TeamId" }', `'DRY'; & '${dir}/s.ps1' -WhatIf 3>&1; 'REAL'; & '${dir}/s.ps1' -Confirm:$false 3>&1`].join('\n'));
    const [, dry, real] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^(?:DRY|REAL)$/m);
    expect(dry).toContain('What if'); expect(dry).not.toContain('ARCHIVE'); expect(real).toContain(`ARCHIVE ${guid(3)}`); expect(real).not.toContain(`ARCHIVE ${guid(2)}`); expect(real).toContain('already archived'); expect(real).toContain('1 failed');
  });
});
