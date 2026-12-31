import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, freeLicencesScript, licenceNeed, licencePlan } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, base = generateDatasets(PROFILES[1]!, now);
const SKU = { SPE_E5: 1, SPE_E3: 2, POWER_BI_PRO: 3, VISIOCLIENT: 4, MCOEV: 5, FLOW_FREE: 6, MYSTERY: 7 } as const, PLANS: Record<keyof typeof SKU, string[]> = { SPE_E5: ['EXCHANGE_S_ENTERPRISE', 'SHAREPOINTENTERPRISE', 'MCOEV', 'AAD_PREMIUM_P2'], SPE_E3: ['EXCHANGE_S_ENTERPRISE', 'SHAREPOINTENTERPRISE', 'AAD_PREMIUM'], POWER_BI_PRO: ['BI_AZURE_P2', 'EXCHANGE_S_FOUNDATION'], VISIOCLIENT: ['VISIO', 'ONEDRIVE_BASIC'], MCOEV: ['MCOEV'], FLOW_FREE: ['FLOW'], MYSTERY: [] };
type U = { lic: (keyof typeof SKU)[]; off?: true; last?: string | null; kind?: string };
const data = (us: U[], more: Partial<Record<keyof typeof SKU, number>> = {}, x: Partial<Record<keyof Datasets, unknown>> = {}): Datasets => ({ ...base, users: { ...base.users, status: 'ok', data: us.map((u, i) => ({ id: guid(100 + i), displayName: `Person ${i}`, userPrincipalName: `p${i}@northfield.example`, userType: 'Member', accountEnabled: !u.off, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: u.lic.map((l) => guid(SKU[l])), lastSignIn: u.last === undefined ? '2026-12-30T00:00:00Z' : u.last, ...(u.kind ? { kind: u.kind } : {}) })) },
  skus: { ...base.skus, status: 'ok', data: (Object.keys(SKU) as (keyof typeof SKU)[]).map((k) => { const consumed = us.filter((u) => u.lic.includes(k)).length; return { skuId: guid(SKU[k]), skuPartNumber: k, enabled: Math.max(1, consumed + (more[k] ?? 0)), consumed, servicePlans: PLANS[k] }; }) }, ...x } as Datasets);
const of = (us: U[], more = {}, x = {}) => licencePlan(data(us, more, x), now, 90, { SPE_E3: 36 })!, advice = (u: U) => Object.fromEntries(of([u]).rows.map((r) => [r.product, r.advice]));

describe('licences that can be used again', () => {
  it('knows what is lost when the licence goes', () => {
    expect(advice({ lic: ['SPE_E3', 'POWER_BI_PRO', 'VISIOCLIENT', 'FLOW_FREE'], off: true })).toEqual({ 'Microsoft 365 E3': 'Save first', 'Power BI Pro': 'Free now', 'Visio Plan 2': 'Free now' });
    expect(advice({ lic: ['VISIOCLIENT'], off: true })).toEqual({ 'Visio Plan 2': 'Save first' }); expect(advice({ lic: ['MCOEV'], off: true })).toEqual({ 'Teams Phone Standard': 'Save first' }); expect(advice({ lic: ['MYSTERY'], off: true })).toEqual({ MYSTERY: 'Save first' });
    expect(of([{ lic: ['SPE_E5'], off: true }]).rows[0]!.why).toContain('Save the mailbox, the files in OneDrive and the phone number first.'); expect(advice({ lic: ['SPE_E3'] })).toEqual({});
  });
  it('never frees both of two licences that hold the same mailbox', () => { expect(advice({ lic: ['SPE_E3', 'SPE_E5'], off: true })).toEqual({ 'Microsoft 365 E5': 'Save first', 'Microsoft 365 E3': 'Free now' }); });
  it('asks about accounts that are quiet, and leaves marked ones alone', () => {
    expect(advice({ lic: ['POWER_BI_PRO'], last: '2026-01-01T00:00:00Z' })).toEqual({ 'Power BI Pro': 'Ask first' }); expect(advice({ lic: ['SPE_E3'], last: null, kind: 'service' })).toEqual({ 'Microsoft 365 E3': 'Leave alone' }); expect(advice({ lic: ['SPE_E3'], off: true, kind: 'shared' })).toEqual({ 'Microsoft 365 E3': 'Leave alone' });
    expect(advice({ lic: ['SPE_E3', 'SPE_E5'] })).toEqual({ 'Microsoft 365 E3': 'Paid twice' }); expect(licencePlan({ ...data([{ lic: ['SPE_E3'] }]), users: { ...data([]).users, status: 'forbidden', data: null } }, now, 90)).toBeNull();
    const d = data([{ lic: ['SPE_E3'] }]); delete (d.users.data![0] as { lastSignIn?: unknown }).lastSignIn; d.users.status = 'partial'; d.users.detail = 'Sign-in activity needs Entra ID P1'; expect(licencePlan(d, now, 90)).toMatchObject({ rows: [], gaps: [expect.stringContaining('Sign-in dates')] });
  });
  it('points at mailboxes that need no licence, and leaves free products out', () => {
    const why = (l: U['lic']) => of([{ lic: l, last: null }]).rows[0]!.why; expect(why(['SPE_E3'])).toContain('make it a shared one'); expect(why(['POWER_BI_PRO'])).not.toContain('shared');
    const d = data([{ lic: ['POWER_BI_PRO'], off: true }]); d.skus.data!.find((s) => s.skuId === guid(3))!.skuPartNumber = 'SMB_APPS'; expect(licencePlan(d, now, 90)!).toMatchObject({ rows: [], script: null });
  });
  it('says how many have to be bought', () => {
    const us: U[] = [{ lic: ['SPE_E3'], off: true }, { lic: ['SPE_E3', 'SPE_E5'] }, { lic: ['SPE_E3'], last: null }], p = of(us, { SPE_E3: 1 });
    expect(licenceNeed(p, guid(2), 1)).toMatchObject({ steps: [{ from: 'unassigned', count: 1 }], buy: 0, ask: 0, saved: 36 }); expect(licenceNeed(p, guid(2), 5)).toMatchObject({ steps: [{ from: 'unassigned', count: 1 }, { from: 'now', count: 1 }, { from: 'later', count: 1 }], buy: 2, ask: 1, saved: 108 });
    for (const bad of [0, -1, 1.5, NaN]) expect(licenceNeed(p, guid(2), bad)).toBeNull(); expect(licenceNeed(p, guid(6), 1)).toBeNull(); expect(licenceNeed(p, guid(3), 2)).toMatchObject({ steps: [{ from: 'unassigned', count: 1 }], buy: 1, saved: null });
    const short = of(us, { SPE_E3: -1 }); expect(licenceNeed(short, guid(2), 1)).toMatchObject({ short: 1, buy: 0, steps: [{ from: 'now', count: 1 }, { from: 'later', count: 1 }] }); expect(short.gaps[0]).toContain('More are assigned than bought');
  });
  it('puts only what is safe in the script', () => { const p = of([{ lic: ['SPE_E3', 'POWER_BI_PRO'], off: true }, { lic: ['SPE_E3', 'SPE_E5'] }, { lic: ['POWER_BI_PRO'], last: null }]); expect(p.scripted).toBe(2); expect(p.script).toContain(`Sku = '${guid(2)}'; Keep = '${guid(1)}'`); expect(p.script).not.toContain(guid(102)); expect(freeLicencesScript([{ user: "'; evil", sku: guid(1), keep: null }]).script).toBeNull(); });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script checks the account again before it removes anything', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-licences-')), row = (u: number, keep: number | null = null) => ({ user: guid(u), sku: guid(2), keep: keep === null ? null : guid(keep) });
    writeFileSync(join(dir, 's.ps1'), freeLicencesScript([row(1), row(2), row(3), row(4), row(5, 1), row(6, 1), row(9)]).script!.replace(/^#Requires.*$/gm, ''));
    // The Graph cmdlets are replaced. 1 is off, 2 is on again, 3 has it from a group, 4 has lost it, 5 has the larger one, 6 does not, 9 is gone.
    writeFileSync(join(dir, 'run.ps1'), ["function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }", `function Get-MgUser { [CmdletBinding()] param($UserId, $Property) $k = [int]$UserId.Substring(35); if ($k -eq 9) { throw 'gone' }; $l = @(); if ($k -ne 4) { $l += [pscustomobject]@{ SkuId = '${guid(2)}'; AssignedByGroup = $(if ($k -eq 3) { 'g' }) } }; if ($k -eq 5) { $l += [pscustomobject]@{ SkuId = '${guid(1)}'; AssignedByGroup = $null } }; [pscustomobject]@{ Id = $UserId; DisplayName = "P$k"; UserPrincipalName = "p$k"; AccountEnabled = ($k -in 2, 5, 6); LicenseAssignmentStates = $l } }`,
      'function Set-MgUserLicense { [CmdletBinding(SupportsShouldProcess)] param($UserId, $AddLicenses, $RemoveLicenses) Write-Host "TAKE $UserId $RemoveLicenses" }', `'DRY'; & '${dir}/s.ps1' -WhatIf 3>&1; 'REAL'; & '${dir}/s.ps1' -Confirm:$false 3>&1`].join('\n'));
    const [, dry, real] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^(?:DRY|REAL)$/m);
    expect(dry).toContain('What if'); expect(dry).not.toContain('TAKE'); expect(real!.match(/TAKE \S+/g)).toEqual([`TAKE ${guid(1)}`, `TAKE ${guid(5)}`]);
    for (const t of ['turned on again', 'from a group', 'no longer has the licence', 'no longer has the larger licence', '1 failed']) expect(real).toContain(t);
  });
});
