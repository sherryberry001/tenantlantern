import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type CaPolicy, type Datasets, policiesToTurnOn, turnOn } from '../src/index';
import { turnOnScript } from '../src/scripts';

const now = new Date('2026-12-31T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', SYNC = 'd29b2b05-8046-44ba-8758-1e26182fcf32', ID = '11111111-2222-4333-8444-555555555555', ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const account = (id: string, x: object = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(900), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1), ...x });
const mfa = (id: string, methods: string[] = ['microsoftAuthenticatorPush'], x: object = {}) => ({ id, userPrincipalName: '', isAdmin: false, isMfaRegistered: methods.length > 0, isMfaCapable: methods.length > 0, isPasswordlessCapable: false, methods, ...x });
const role = (principalId: string, roleId = GA) => ({ id: `${principalId}${roleId}`, principalId, principalName: '', principalType: 'user', roleId, roleName: 'Role', scope: '/' });
const rule = (x: Partial<CaPolicy> = {}): CaPolicy => ({ id: ID, displayName: 'New', state: 'enabledForReportingButNotEnforced', includeUsers: ['All'], excludeUsers: ['spare'], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, limits: [], excludeRoles: [], guests: { include: null, exclude: null }, session: [], changed: ago(100), ...x });
function make(p: Partial<CaPolicy> = {}, x: Record<string, object> = {}, others: CaPolicy[] = []): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  const base = { users: [account('spare'), account('ann'), account('boss')], mfaRegistration: [mfa('spare'), mfa('ann'), mfa('boss')], roleAssignments: [role('spare'), role('boss')], groups: [], policyGroups: [], caPolicies: [rule(p), ...others], securityDefaults: { isEnabled: false } };
  for (const [k, data] of Object.entries({ ...base, ...x })) d[k] = { ...d[k], status: 'ok', data }; return d as unknown as Datasets;
}
const ask = (...a: Parameters<typeof make>) => turnOn(make(...a), ID, now, 90)!, ann = (t: ReturnType<typeof ask>) => t.rows.find((r) => r.id === 'ann')!, titles = (t: ReturnType<typeof ask>) => t.steps.map((s) => s.title);
const only = (m: object, u: object = {}) => ({ users: [account('spare'), account('ann', u), account('boss')], mfaRegistration: [mfa('spare'), m, mfa('boss')] });

describe('before a policy is turned on', () => {
  it('is ready when everyone can do what it asks for, and never answers for a policy that is on', () => {
    expect(ask()).toMatchObject({ verdict: 'Looks ready', state: 'Report-only', out: ['Name spare'], count: { 'Can pass': 2 }, blocked: null }); expect(turnOn(make({ state: 'enabled' }), ID, now, 90)).toBeNull(); expect(turnOn(make(), 'other', now, 90)).toBeNull();
    expect(titles(ask({ state: 'disabled' }))[0]).toBe('Let it only report first'); expect(titles(ask())).not.toContain('Let it only report first');
  });
  it('finds who is stopped and who has to act', () => {
    const none = ask({}, only(mfa('ann', []))); expect(none.verdict).toBe('Check people first'); expect(ann(none)).toMatchObject({ level: 'Has to act', fix: 'register' }); expect(none.message).toContain('ann@x.example'); expect(titles(none)[0]).toBe('Ask people to register MFA first');
    expect(ann(ask({}, only(mfa('ann', ['mobilePhone'], { isMfaCapable: false }))))).toMatchObject({ level: 'Stopped', fix: 'allowed' }); expect(ann(ask({}, only(mfa('ann'), { kind: 'service' })))).toMatchObject({ level: 'Stopped', fix: 'system' }); expect(ann(ask({}, only(mfa('ann'), { kind: 'shared' })))).toMatchObject({ level: 'Has to act', fix: 'shared' });
    expect(ann(ask({}, { roleAssignments: [role('spare'), role('ann', SYNC)] }))).toMatchObject({ level: 'Stopped', fix: 'system' }); expect(ann(ask({}, only(mfa('other'))))).toMatchObject({ level: 'Not known' });
    const strong = { grantControls: [], authenticationStrength: 'Phishing-resistant MFA' }; expect(ann(ask(strong))).toMatchObject({ level: 'Stopped', fix: 'passkey' }); expect(ann(ask(strong, only(mfa('ann', ['fido2SecurityKey']))))).toMatchObject({ level: 'Can pass' }); expect(ann(ask({ ...strong, authenticationStrength: 'custom' }))).toMatchObject({ level: 'Not known' });
  });
  it('takes the best of alternatives and the worst of demands', () => {
    const both = ['mfa', 'compliantDevice']; expect(ann(ask({ grantControls: both }))).toMatchObject({ level: 'Can pass' }); expect(ann(ask({ grantControls: both, grantOperator: 'AND' }))).toMatchObject({ level: 'Not known' });
    const guest = only(mfa('other'), { userType: 'Guest' }); expect(ann(ask({}, guest)).level).toBe('Can pass'); expect(ann(ask({ grantControls: ['compliantDevice'] }, guest))).toMatchObject({ level: 'Stopped', fix: 'guest-device' }); expect(ann(ask({ grantControls: both }, guest)).level).toBe('Can pass'); expect(ann(ask({ grantControls: both, grantOperator: 'AND' }, guest)).level).toBe('Stopped');
  });
  it('sees what another policy already does, but not when that one is limited', () => {
    const other = (x: Partial<CaPolicy>) => ann(ask({}, only(mfa('ann', [])), [rule({ id: 'q', state: 'enabled', ...x })])).level; expect(other({})).toBe('Nothing new');
    for (const x of [{ includeApps: ['Office365'] }, { limits: ['some places'] }, { signInRiskLevels: ['high'] }, { grantControls: ['mfa', 'compliantDevice'] }, { excludeUsers: ['ann'] }, { state: 'disabled' as const }]) expect(other(x), JSON.stringify(x)).toBe('Has to act'); expect(other({ grantControls: ['mfa', 'compliantDevice'], grantOperator: 'AND' })).toBe('Nothing new');
  });
  it('warns when no administrator is sure to get in, and gives no script then', () => {
    const lock = ask({ grantControls: ['compliantDevice'], excludeUsers: [] }); expect(lock).toMatchObject({ verdict: 'Could lock you out', script: null }); expect(lock.blocked).toContain('emergency account'); expect(lock.steps[0]).toMatchObject({ title: 'Leave out an emergency account', urgent: true });
    expect(ask({ grantControls: ['block'], excludeUsers: [] }).verdict).toBe('Could lock you out'); expect(ask({ grantControls: ['compliantDevice'] }).verdict).toBe('Read the log first'); expect(ask({ grantControls: ['compliantDevice'], excludeUsers: [], includeApps: ['Office365'] }).verdict).toBe('Read the log first');
    // Everyone can do MFA, so nobody is locked out, but a mistake can still happen.
    const open = ask({ excludeUsers: [] }); expect(open.verdict).toBe('Looks ready'); expect(titles(open)[0]).toBe('Leave out an emergency account');
    const own = ask({}, only(mfa('ann'), { kind: 'emergency' })); expect(own.steps[0]).toMatchObject({ urgent: true, items: [{ name: 'Name ann' }] });
  });
  it('sends conditions that cannot be known to the log', () => {
    const old = ask({ grantControls: ['block'], clientAppTypes: ['other'], excludeUsers: [] }); expect(old).toMatchObject({ verdict: 'Read the log first', only: 'from old programs that cannot do MFA' }); expect(old.query).toContain(`== "${ID}"`); expect(ask().query).toContain('reportOnlyFailure');
  });
  it('never says ready when data is missing', () => {
    const cut = (k: keyof Datasets, status: string, keep = false) => { const d = make(); (d as unknown as Record<string, object>)[k] = { ...d[k], status, data: keep ? d[k].data : null }; return turnOn(d, ID, now, 90); };
    expect(cut('users', 'forbidden')).toBeNull(); expect(cut('caPolicies', 'forbidden')).toBeNull(); expect(cut('mfaRegistration', 'forbidden')).toMatchObject({ gaps: [expect.stringContaining('MFA report')] }); expect(cut('mfaRegistration', 'forbidden')!.verdict).not.toBe('Looks ready');
    for (const v of [cut('users', 'partial', true), cut('roleAssignments', 'partial', true), cut('roleAssignments', 'error')]) expect(v!.verdict).toBe('Not known');
    expect(ask({ includeUsers: [], includeGroups: ['dark'] }).rows.every((r) => r.level === 'Not known')).toBe(true); expect(ask({ includeUsers: [], includeGroups: ['g'] }, { policyGroups: [{ id: 'g', displayName: 'Empty', memberIds: [] }] })).toMatchObject({ verdict: 'Not known', summary: expect.stringContaining('reaches nobody') });
  });
  it('shows accounts that nobody uses, without letting them decide', () => {
    const t = ask({}, only(mfa('ann', []), { lastSignIn: ago(300) })); expect(t).toMatchObject({ verdict: 'Looks ready', message: null }); expect(ann(t)).toMatchObject({ level: 'Has to act', quiet: true }); expect(ask({}, only(mfa('ann'), { accountEnabled: false })).rows.map((r) => r.id)).toEqual(['boss']);
    expect(titles(ask({}, { securityDefaults: { isEnabled: true } }))).toContain('Plan the change from security defaults');
  });
  it('works for every demo tenant, in plain words', () => {
    for (const p of PROFILES) { const all = policiesToTurnOn(generateDatasets(p, now), now, 90); expect(all.length).toBeGreaterThan(0); for (const t of all) { expect(t.text + t.summary).not.toMatch(/[—!]/); expect(t.rows.length).toBe(Object.values(t.count).reduce((a, b) => a + b, 0)); } }
  });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script moves one step, goes back, and stops when something is wrong', { timeout: 60_000 }, () => {
    expect(turnOnScript({ id: "'; evil", from: 'disabled', doors: true })).toBeNull();
    const dir = mkdtempSync(join(tmpdir(), 'lantern-turn-on-')), save = (name: string, from: 'disabled' | 'enabledForReportingButNotEnforced') => writeFileSync(join(dir, name), turnOnScript({ id: ID, from, doors: true })!.replace(/^#Requires.*$/gm, '')); save('on.ps1', 'enabledForReportingButNotEnforced'); save('try.ps1', 'disabled');
    // The Graph cmdlets are replaced, so this never leaves the computer.
    const run = (name: string, state: string, file: string, args: string, out = "@('x')") => `'#${name}'; $global:state = '${state}'; $global:out = ${out}; try { & '${dir}/${file}' ${args} } catch { "ERR $_" }`;
    writeFileSync(join(dir, 'run.ps1'), ["function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }", 'function Get-MgIdentityConditionalAccessPolicy { param($ConditionalAccessPolicyId) [pscustomobject]@{ DisplayName = "P"; State = $global:state; Conditions = @{ Users = @{ ExcludeUsers = $global:out; ExcludeGroups = $null } } } }', 'function Update-MgIdentityConditionalAccessPolicy { [CmdletBinding(SupportsShouldProcess)] param($ConditionalAccessPolicyId, $BodyParameter) Write-Host "SET $($BodyParameter.state)"; $global:state = $BodyParameter.state }',
      run('dry', 'enabledForReportingButNotEnforced', 'on.ps1', '-WhatIf'), run('on', 'enabledForReportingButNotEnforced', 'on.ps1', '-Confirm:$false'), run('undo', 'enabled', 'on.ps1', '-Undo -Confirm:$false', '@()'), run('none', 'enabledForReportingButNotEnforced', 'on.ps1', '-Confirm:$false', '@()'), run('sure', 'enabledForReportingButNotEnforced', 'on.ps1', '-NoException -Confirm:$false', '@()'), run('moved', 'disabled', 'on.ps1', '-Confirm:$false'), run('trial', 'disabled', 'try.ps1', '-Confirm:$false', '@()')].join('\n'));
    const parts = Object.fromEntries(execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^#/m).slice(1).map((x) => [x.split('\n')[0]!.trim(), x]));
    expect(parts.dry).toContain('What if'); expect(parts.dry).not.toContain('SET'); expect(parts.on).toContain('SET enabled\n'); expect(parts.undo).toContain('SET enabledForReportingButNotEnforced'); expect(parts.none).toContain('ERR Nobody is an exception'); expect(parts.none).not.toContain('SET'); expect(parts.sure).toContain('SET enabled\n'); expect(parts.moved).toMatch(/ERR .*is disabled, not enabledForReporting/); expect(parts.trial).toContain('SET enabledForReportingButNotEnforced');
  });
});
