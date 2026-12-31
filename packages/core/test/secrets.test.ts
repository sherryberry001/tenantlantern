import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, DEFAULT_SETTINGS, expiredSecretsScript, questionsByPerson, readyJobs, secrets } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, at = (days: number) => new Date(now.getTime() + days * 864e5).toISOString(), base = generateDatasets(PROFILES[1]!, now);
const user = (i: number, x = {}) => ({ id: guid(i), displayName: `Person ${i}`, userPrincipalName: `p${i}@northfield.example`, userType: 'Member' as const, accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: at(-1), ...x });
type Cred = [start: number, end: number, type?: 'secret' | 'certificate'];
type App = { name?: string; creds: Cred[]; last?: number | null; owners?: number[]; made?: number; off?: true };
const data = (apps: App[], x: Partial<Record<keyof Datasets, unknown>> = {}): Datasets => ({ ...base, users: { ...base.users, status: 'ok', data: [user(1), user(2), user(3, { accountEnabled: false })] },
  applications: { ...base.applications, status: 'ok', data: apps.map((a, i) => ({ id: guid(100 + i), appId: guid(200 + i), displayName: a.name ?? `App ${i}`, createdDateTime: at(a.made ?? -900), ownerCount: (a.owners ?? [1]).length, ownerIds: (a.owners ?? [1]).map(guid), credentials: a.creds.map(([s, e, type], k) => ({ keyId: guid(1000 + i * 10 + k), type: type ?? 'secret', startDateTime: at(s), endDateTime: at(e) })) })) },
  servicePrincipals: { ...base.servicePrincipals, status: 'ok', data: apps.map((a, i) => ({ id: guid(300 + i), appId: guid(200 + i), displayName: a.name ?? `App ${i}`, publisher: null, verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: !a.off, applicationPermissions: [], tenantWideScopes: [] })) },
  appSignIns: { ...base.appSignIns, status: 'ok', data: apps.flatMap((a, i) => (a.last === null ? [] : [{ appId: guid(200 + i), asApp: at(a.last ?? -1), forUser: null, last: at(a.last ?? -1) }])) }, ...x } as Datasets);
const of = (apps: App[], x = {}) => secrets(data(apps, x), now, DEFAULT_SETTINGS)!, advice = (a: App, x = {}) => of([a], x).rows.map((r) => r.advice).sort();

describe('secrets and certificates', () => {
  it('tells what stops, and what only looks urgent', () => {
    expect(advice({ creds: [[-300, 9]] })).toEqual(['Renew']); expect(of([{ creds: [[-300, 9]] }]).rows[0]!.why).toBe('Runs out in 9 days, and nothing replaces it. The app last signed in 1 day ago.');
    expect(advice({ creds: [[-300, 9]], last: null })).toEqual(['Let it run out']); expect(advice({ creds: [[-300, 9]], off: true })).toEqual(['Let it run out']); expect(advice({ creds: [[-300, 9], [-5, 300]] })).toEqual(['Fine', 'Switch over']);
    expect(advice({ creds: [[-100, 200]] })).toEqual(['Fine']); expect(advice({ creds: [[-300, 900]] })).toEqual(['Shorter next time']); expect(advice({ creds: [[-300, 900, 'certificate']] })).toEqual(['Fine']);
    expect(advice({ creds: [[-300, 200]], last: null })).toEqual(['Looks unused']); expect(advice({ creds: [[-300, 60], [-5, 300]] })).toEqual(['Ask which is used', 'Fine']); expect(advice({ name: 'P2P Server', creds: [[-300, 3, 'certificate']] })).toEqual(['Leave alone']);
  });
  it('does not call an app unused when that is not known', () => {
    expect(advice({ creds: [[-10, 9]], last: null, made: -10 })).toEqual(['Renew']); for (const s of [{ status: 'forbidden', data: null }, { status: 'partial', data: [] }, undefined]) { const x = of([{ creds: [[-300, 9]] }, { creds: [[-100, 200]] }], { appSignIns: s }); expect(x.rows.map((r) => r.advice)).toEqual(['Renew', 'Fine']); expect(x.rows[0]!.why).toContain('not known'); expect(x.gaps[0]).toMatch(/sign-ins for apps/i); }
    expect(secrets(data([], { applications: { status: 'forbidden', data: null } }), now, DEFAULT_SETTINGS)).toBeNull();
  });
  it('finds what may have stopped when a secret ran out', () => {
    const stopped = of([{ creds: [[-300, -10]], last: -12 }]).rows[0]!, trying = of([{ creds: [[-300, -10]], last: -1 }]).rows[0]!;
    expect(stopped).toMatchObject({ advice: 'Check now', why: expect.stringContaining('something may have stopped') }); expect(trying).toMatchObject({ advice: 'Check now', why: expect.stringContaining('fails each time') });
    expect(advice({ creds: [[-300, -10]], last: -60 })).toEqual(['Remove']); expect(advice({ creds: [[-900, -500]], last: -505 })).toEqual(['Remove']); expect(advice({ creds: [[-300, -10], [-20, 300]] })).toEqual(['Fine', 'Remove']);
  });
  it('asks one active owner, also in the message with everything', () => {
    const apps: App[] = [{ name: 'Sync', creds: [[-300, 9]], owners: [3, 2, 1] }, { name: 'Bridge', creds: [[-300, 5], [-2, 300]] }, { name: 'Lost', creds: [[-300, 9]], owners: [3] }], x = of(apps);
    expect(x.asks).toHaveLength(1); expect(x.asks[0]).toMatchObject({ name: 'Person 1', apps: ['Bridge', 'Sync'] }); expect(x.alone).toEqual(['Lost']); expect(x.asks[0]!.message).toContain('- Sync: the secret runs out on 9 January 2027, and nothing replaces it');
    expect(secrets(data(apps), now, DEFAULT_SETTINGS, 'sv')!.asks[0]!.message).toContain('- Sync: hemligheten går ut den 9 januari 2027');
    const q = questionsByPerson(data(apps), now, 90).people.find((p) => p.id === guid(1))!; expect(q.questions.some((y) => y.key === 'secrets')).toBe(true); expect(q.message).toContain('APPS WITH A SECRET THAT RUNS OUT');
    expect(questionsByPerson(data(apps), now, 90, 'en', {}, { credentialWarningDays: 1 }).people.flatMap((p) => p.questions).some((y) => y.key === 'secrets')).toBe(false);
    const old = data(apps); for (const a of old.applications.data!) delete a.ownerIds; expect(secrets(old, now, DEFAULT_SETTINGS)!.gaps[0]).toContain('who owns the apps');
  });
  it('is a job to do when something runs out or can be removed', () => {
    const j = readyJobs(data([{ name: 'Sync', creds: [[-300, 9]] }, { creds: [[-300, -10], [-20, 300]] }]), now, DEFAULT_SETTINGS); expect(j.find((x) => x.key === 'secrets')).toMatchObject({ title: 'Renew or check 1 app secret', have: 'Message' }); expect(j.find((x) => x.key === 'expired')).toMatchObject({ title: 'Remove 1 secret that has run out', have: 'Script' });
    expect(readyJobs(data([{ creds: [[-300, 200]] }]), now, DEFAULT_SETTINGS).some((x) => ['secrets', 'expired'].includes(x.key))).toBe(false);
  });
  it('puts only secrets that have run out in the script', () => { const x = of([{ creds: [[-900, -500], [-900, -500, 'certificate'], [-20, 300]] }]); expect(x).toMatchObject({ scripted: 1, certificates: 1 }); expect(x.script).toContain(guid(1000)); expect(x.script).not.toContain(guid(1001)); expect(x.script).not.toContain(guid(1002)); expect(expiredSecretsScript([{ app: "'; evil", key: guid(1) }]).script).toBeNull(); });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script never removes a secret that works', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-secrets-')); writeFileSync(join(dir, 's.ps1'), expiredSecretsScript([1, 2, 3, 4].map((k) => ({ app: guid(k === 4 ? 9 : 8), key: guid(k) }))).script!.replace(/^#Requires.*$/gm, ''));
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 'run.ps1'), ["function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }", `function Get-MgApplication { [CmdletBinding()] param($ApplicationId, $Property) if ($ApplicationId -like '*9') { throw 'gone' }; [pscustomobject]@{ DisplayName = 'App'; PasswordCredentials = @([pscustomobject]@{ KeyId = '${guid(1)}'; EndDateTime = [datetime]::UtcNow.AddDays(-2) }, [pscustomobject]@{ KeyId = '${guid(2)}'; EndDateTime = [datetime]::UtcNow.AddDays(2) }) } }`,
      'function Remove-MgApplicationPassword { [CmdletBinding(SupportsShouldProcess)] param($ApplicationId, $KeyId) Write-Host "REMOVE $KeyId" }', `'DRY'; & '${dir}/s.ps1' -WhatIf 3>&1; 'REAL'; & '${dir}/s.ps1' -Confirm:$false 3>&1`].join('\n'));
    const [, dry, real] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^(?:DRY|REAL)$/m);
    expect(dry).toContain('What if'); expect(dry).not.toContain('REMOVE'); expect(real).toContain(`REMOVE ${guid(1)}`); expect(real).not.toContain(`REMOVE ${guid(2)}`); expect(real).toContain('has not run out'); expect(real).toContain('already gone'); expect(real).toContain('1 failed');
  });
});
