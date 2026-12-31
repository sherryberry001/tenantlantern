import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { appLeak, appLeakScript, appsToProtect, type Datasets, SCRIPT_TOOL } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), at = (days: number) => new Date(now.getTime() + days * 864e5).toISOString(), guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, base = generateDatasets(PROFILES[0]!, now);
const GA = '62e90394-69f5-4237-9190-012177145e10', APP_ADMIN = '9b895d92-2cd3-44c7-9d02-a6ac2d5ea5c3';
type X = { perms?: string[]; scopes?: string[]; role?: [string, string?]; creds?: [number, number, ('secret' | 'certificate')?][]; last?: number | null; off?: true; outside?: true; owned?: false; appId?: string; other?: string[]; more?: Partial<Record<keyof Datasets, unknown>> };
const data = (x: X): Datasets => { const owner = base.users.data!.find((u) => u.accountEnabled && u.userType === 'Member')!, sp = (n: number, perms: string[], extra = {}) => ({ id: guid(n), appId: guid(n + 100), displayName: `App ${n}`, publisher: null, verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: true, applicationPermissions: perms, tenantWideScopes: [], ...extra });
  return { ...base, servicePrincipals: { ...base.servicePrincipals, status: 'ok', data: [sp(1, x.perms ?? [], { tenantWideScopes: x.scopes ?? [], accountEnabled: !x.off, ...(x.appId ? { appId: x.appId } : {}) }), sp(2, x.other ?? [])] },
    applications: { ...base.applications, status: 'ok', data: x.outside ? [] : [{ id: guid(50), appId: x.appId ?? guid(101), displayName: 'App 1', createdDateTime: at(-900), ownerCount: x.owned === false ? 0 : 1, ownerIds: x.owned === false ? [] : [owner.id], credentials: (x.creds ?? [[-30, 200, 'certificate']]).map(([s, e, type], i) => ({ keyId: guid(60 + i), type: type ?? 'secret', startDateTime: at(s), endDateTime: at(e) })) }] },
    appSignIns: { ...base.appSignIns, status: 'ok', data: x.last === null ? [] : [{ appId: x.appId ?? guid(101), asApp: at(x.last ?? -1), forUser: null, last: at(x.last ?? -1) }] },
    roleAssignments: { ...base.roleAssignments, status: 'ok', data: x.role ? [{ id: 'r', principalId: guid(1), principalName: 'App 1', principalType: 'servicePrincipal', roleId: x.role[0], roleName: 'Role', scope: x.role[1] ?? '/' }] : [] }, directoryChanges: { ...base.directoryChanges, status: 'ok', data: [] }, ...x.more } as Datasets; };
const of = (x: X = {}) => appLeak(data(x), `app:${guid(1)}`, now, 90)!, titles = (x: X) => of(x).steps.map((s) => s.title);

describe('if the secret of an app leaks', () => {
  it('knows how far the app reaches without anyone signing in', () => {
    expect(of({ perms: ['User.Read.All'] })).toMatchObject({ reach: 'own', summary: expect.stringContaining('none of it is among the most powerful') }); expect(of({ scopes: ['Mail.Read'] }).summary).toContain('Somebody also has to sign in');
    expect(of({ perms: ['Mail.Read'] })).toMatchObject({ reach: 'wide', can: [{ title: 'Mail.Read', detail: 'Read all mail' }] }); expect(of({ perms: ['AppRoleAssignment.ReadWrite.All'] }).reach).toBe('tenant'); expect(of({ role: [GA] }).reach).toBe('tenant'); expect(of({ role: [GA, '/administrativeUnits/1'] }).reach).toBe('own');
  });
  it('follows an app that can add a secret to a stronger one', () => {
    for (const x of [{ perms: ['Application.ReadWrite.All'] }, { role: [APP_ADMIN] as [string] }]) { expect(of(x).reach).toBe('wide'); expect(of({ ...x, other: ['RoleManagement.ReadWrite.Directory'] }).reach).toBe('tenant'); }
  });
  it('names each weakness, and says when it could not know', () => {
    const says = (x: X) => of(x).weak.map((w) => w.text).join('|'); expect(says({})).toBe(''); expect(says({ creds: [[-30, 200]] })).toContain('easier to copy'); expect(says({ creds: [[-30, 200], [-400, 100]] })).toMatch(/2 secrets that work.*more than a year/); expect(says({ creds: [[-400, -10]], last: -200 })).toBe(''); expect(of({ creds: [[-400, -10]] }).summary).toContain('works now'); expect(says({ owned: false })).toContain('no owner'); expect(says({ last: -200 })).toContain('Not used for 200 days'); expect(says({ last: null })).toContain('No sign-in is recorded');
    const x = of({ last: null, more: { appSignIns: { status: 'forbidden', data: null }, roleAssignments: { status: 'forbidden', data: null }, directoryChanges: undefined } }); expect(x.weak).toEqual([]); expect(x.gaps).toHaveLength(3); expect(x.stops).toBe('It is not known if the app is used.'); expect(x.summary).toContain('could not be read');
  });
  it('puts what stops the leak first', () => {
    expect(titles({ perms: ['Mail.Read'] }).slice(0, 3)).toEqual(['Turn off sign-in for the app', 'Remove every secret and certificate', 'See where it signed in from']); expect(titles({ role: [GA] })).toContain('Look for ways back in'); expect(titles({ outside: true })).toContain('Call the supplier'); expect(titles({ outside: true })).not.toContain('Remove every secret and certificate');
    expect(titles({ off: true })).not.toContain('Turn off sign-in for the app'); expect(of({ off: true }).stops).toContain('already turned off'); expect(of({}).stops).toMatch(/last signed in 1 day ago\. Tell /); expect(of({ last: null }).stops).toContain('Probably nothing');
    expect(of({ perms: ['Mail.Read'] }).text).toContain('[ ] 1. Turn off sign-in for the app (first)'); expect(of().query).toContain(`ServicePrincipalId == "${guid(1)}"`);
  });
  it('shows what the audit log says about the app and by the app', () => {
    const e = (days: number, activity: string, x: object) => ({ at: at(days), activity, by: 'Someone', byId: null, app: false, targets: [], ...x });
    const l = of({ more: { directoryChanges: { status: 'ok', data: [e(-3, 'Update application – Certificates and secrets management', { targets: [guid(50)] }), e(-3, 'Update application – Certificates and secrets management', { targets: [guid(1)] }), e(-2, 'Add member to role', { app: true, byId: guid(1), by: 'App 1' }), e(-1, 'Add user', { targets: [guid(9)] })] } } }).log; expect(l.map((x) => [x.what, x.by])).toEqual([['Done by this app: Add member to role', 'App 1 (app)'], ['Secret or certificate changed, 2 times', 'Someone']]);
  });
  it('lists the apps to protect first, and no app that is off or has no known weakness', () => {
    const first = (x: X) => appsToProtect(data(x), now, 90)!.map((a) => a.id); expect(first({ perms: ['Mail.Read'], owned: false })).toEqual([`app:${guid(1)}`]); expect(first({ perms: ['Mail.Read'] })).toEqual([]); expect(first({ perms: ['Mail.Read'], owned: false, creds: [[-400, -10]] })).toEqual([]); expect(first({ perms: ['Mail.Read'], owned: false, off: true })).toEqual([]); expect(first({ perms: ['User.Read.All'], owned: false })).toEqual([]);
    expect(appsToProtect(data({ more: { roleAssignments: { status: 'error', data: null } } }), now, 90)).toBeNull(); expect(appLeak(base, 'user:x', now, 90)).toBeNull();
  });
  it('gives no script for the app that the scripts sign in with', () => { expect(of({ appId: SCRIPT_TOOL })).toMatchObject({ script: null, blocked: expect.stringContaining('by hand') }); expect(appLeakScript({ sp: "'; evil", app: null, turnOff: true })).toBeNull(); expect(of({ outside: true }).script).not.toContain('RemoveSecrets'); });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script removes secrets only when asked, and goes on after an error', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-leak-')); writeFileSync(join(dir, 's.ps1'), appLeakScript({ sp: guid(1), app: guid(50), turnOff: true })!.replace(/^#Requires.*$/gm, ''));
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 'run.ps1'), ["function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }; $cred = [pscustomobject]@{ KeyId = 'K1'; StartDateTime = (Get-Date); EndDateTime = (Get-Date) }", "function Get-MgServicePrincipal { param($ServicePrincipalId, $Property) [pscustomobject]@{ DisplayName = 'App'; AccountEnabled = $true; PasswordCredentials = $null; KeyCredentials = @($cred) } }; function Get-MgApplication { param($ApplicationId, $Property) [pscustomobject]@{ PasswordCredentials = @($cred); KeyCredentials = $null } }; function Get-MgApplicationFederatedIdentityCredential { param($ApplicationId, [switch]$All) throw 'no access' }",
      `function Get-MgAuditLogDirectoryAudit { param($Filter, [switch]$All) foreach ($a in '${guid(1)}', 'x') { [pscustomobject]@{ ActivityDateTime = 'D'; ActivityDisplayName = "DID $a"; Result = 'success'; InitiatedBy = @{ App = @{ ServicePrincipalId = $a } } } } }`, 'function Update-MgServicePrincipal { [CmdletBinding(SupportsShouldProcess)] param($ServicePrincipalId, [switch]$AccountEnabled) Write-Host "OFF $AccountEnabled" }; function Remove-MgApplicationPassword { [CmdletBinding(SupportsShouldProcess)] param($ApplicationId, $KeyId) Write-Host "REMOVE $KeyId" }',
      `'DRY'; & '${dir}/s.ps1' -RemoveSecrets -WhatIf 3>&1; 'PLAIN'; & '${dir}/s.ps1' -Confirm:$false 3>&1; 'ALL'; & '${dir}/s.ps1' -RemoveSecrets -Confirm:$false 3>&1`].join('\n'));
    const [, dry, plain, all] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^(?:DRY|PLAIN|ALL)$/m);
    expect(dry).toContain('What if'); expect(dry).not.toMatch(/OFF |REMOVE /); expect(plain).toContain('OFF False'); expect(plain).not.toContain('REMOVE '); expect(all).toContain('REMOVE K1');
    expect(plain).toContain('Enterprise application'); expect(plain).toContain(`DID ${guid(1)}`); expect(plain).not.toContain('DID x'); expect(plain).toContain('1 failed');
  });
});
