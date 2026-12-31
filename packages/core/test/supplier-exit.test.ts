import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { closeOutsideScript, companyWord, type Datasets, namesCompany, supplierExit } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), base = generateDatasets(PROFILES[1]!, now), ok = (data: unknown) => ({ status: 'ok', data }), no = { status: 'forbidden', data: null }, ID = (n: number) => `00000000-0000-4000-a000-00000000000${n}`;
const user = (id: string, x = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@northfield.example`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const guest = (id: string, x = {}, domain = 'fabline.example') => user(id, { displayName: `Guest ${id.slice(-1)}`, userPrincipalName: `${id}_${domain}#EXT#@northfield.example`, userType: 'Guest', externalUserState: 'Accepted', ...x });
const team = (name: string, ownerIds: string[], memberIds: string[]) => ({ id: `g-${name}`, displayName: name, visibility: 'Private', ownerCount: ownerIds.length, memberCount: memberIds.length, guestIds: [], memberIds, ownerIds, sensitivityLabel: null, isTeam: true });
const sp = (name: string, publisher: string | null, x = {}) => ({ id: `s-${name}`, appId: `a-${name}`, displayName: name, publisher, verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: true, applicationPermissions: [], tenantWideScopes: [], ...x });
const role = (principalId: string) => ({ id: 'r', principalId, principalName: '', principalType: 'user', roleId: 'x', roleName: 'User Administrator', scope: '/' });
const USERS = [user('ann'), user('idle', { lastSignIn: '2025-01-01T00:00:00Z' }), guest(ID(1)), guest(ID(2), { externalUserState: 'PendingAcceptance', lastSignIn: null }), guest(ID(3), { accountEnabled: false }), guest(ID(4), {}, 'other.example')];
const data = (x: Record<string, unknown> = {}) => ({ ...base, users: ok(USERS), groups: ok([]), roleAssignments: ok([]), applications: ok([]), servicePrincipals: ok([]), caPolicies: ok([]), mailDomains: ok([]), ...x }) as unknown as Datasets;
const of = (x: Record<string, unknown> = {}) => supplierExit(data(x), 'fabline.example', now, 90)!, titles = (x = {}) => of(x).steps.map((s) => s.title);

describe('when you stop working with a company', () => {
  it('finds the company in a domain, and only as a whole word in a name', () => {
    expect(['contoso.com', 'eu.contoso.co.uk', 'svenska-bygg.se', 'ab.se'].map(companyWord)).toEqual(['contoso', 'contoso', 'svenskabygg', null]);
    expect(['Contoso Ltd', 'Con Toso', 'My contoso-sync', 'Contosoft', 'Not Con', null].map((x) => namesCompany(x, 'contoso'))).toEqual([true, true, true, false, false, false]);
  });
  it('takes only the people from that company, and leaves private mail alone', () => {
    const r = of(); expect(r.people.map((p) => [p.id, p.state])).toEqual([[ID(1), 'On'], [ID(2), 'Waiting'], [ID(3), 'Off']]); expect(r.scripted).toBe(2); expect(r.script).toContain(ID(2)); expect(r.script).not.toContain(ID(3)); expect(r.script).not.toContain(ID(4)); expect(titles()).toEqual(['Turn off 2 accounts', 'Check what Lantern cannot see', 'Delete the accounts after a month']);
    expect(supplierExit(data(), 'nobody.example', now, 90)).toBeNull(); expect(supplierExit(data({ users: ok([guest(ID(1), {}, 'gmail.com')]) }), 'gmail.com', now, 90)).toBeNull(); expect(supplierExit(data({ users: no }), 'fabline.example', now, 90)).toBeNull();
  });
  it('puts admin roles first, and keeps those accounts out of the script', () => {
    const r = of({ roleAssignments: ok([role(ID(1))]) }); expect(r.steps[0]).toMatchObject({ title: 'Take away the admin roles', urgent: true, items: [{ detail: 'User Administrator' }] }); expect(r.script).not.toContain(ID(1)); expect(r.scripted).toBe(1);
    for (const s of ['partial', 'forbidden']) { const dark = of({ roleAssignments: { status: s, data: s === 'partial' ? [] : null } }); expect(dark.script).toBeNull(); expect(dark.gaps[0]).toContain('there is no script'); }
    expect(of({ users: ok([guest(ID(1), { kind: 'service' })]) })).toMatchObject({ script: null, people: [{ byHand: expect.stringContaining('not a person') }] });
  });
  it('sees teams that would lose their last owner', () => {
    const r = of({ groups: ok([team('Theirs', [ID(1), 'idle'], [ID(1), 'ann', 'idle']), team('Shared', [ID(1), 'ann'], [ID(1), 'ann']), team('Ours', ['ann'], ['ann'])]) }); expect(r.steps.find((s) => s.title.startsWith('Give'))!.items).toEqual([{ name: 'Theirs', start: 'group:g-Theirs', detail: 'Perhaps Name ann' }]); expect(r.teams.map((t) => t.name)).toEqual(['Shared', 'Theirs']);
  });
  it('finds apps, mail and exceptions that stay when the people are gone', () => {
    const r = of({ servicePrincipals: ok([sp('Sync', null), sp('Planner', 'Fabline AB'), sp('Fab Line Export', null), sp('Other', 'Fablines'), sp('Old', 'Fabline', { accountEnabled: false })]), applications: ok([{ id: 'o', appId: 'a-Sync', displayName: 'Sync', createdDateTime: '', ownerCount: 1, ownerIds: [ID(1)], credentials: [] }]), mailDomains: ok([{ domain: 'northfield.example', mx: [], spf: ['v=spf1 include:_spf.fabline.example ?include:spf.protection.outlook.com -all'], spfLookups: 1, dmarc: null, dkim: [] }]), caPolicies: ok([{ ...base.caPolicies.data![0]!, state: 'enabled', displayName: 'MFA', excludeUsers: [ID(1)] }]) });
    expect(r.apps.map((a) => [a.name, a.guess])).toEqual([['Sync', false], ['Fab Line Export', true], ['Planner', true]]); expect(r.steps.map((s) => s.title)).toEqual(expect.arrayContaining(['Decide about these apps', 'Stop them from sending mail in your name', 'Remove them as exceptions from sign-in policies'])); expect(r.steps.find((s) => s.title.startsWith('Stop'))!.items).toHaveLength(1);
    // An app that only looks like theirs is not named to them.
    expect(r.letter).toContain('- Sync'); expect(r.letter).not.toContain('Planner');
  });
  it('says what was not read', () => { expect(of({ groups: no, servicePrincipals: no, mailDomains: no, caPolicies: no }).gaps).toHaveLength(4); });
  it('writes to the company in both languages', () => { const sv = supplierExit(data(), 'fabline.example', now, 90, 'sv')!.letter, en = of().letter; expect(sv).toContain('Den [datum] stänger vi'); expect(en).toContain('On [date] we close'); expect(en).toContain('- Guest 1'); expect(en).not.toContain('Guest 3'); expect(sv + en + JSON.stringify(of().steps)).not.toMatch(/[—!]|\n\n\n/); });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script turns off, goes back, and leaves staff and administrators alone', { timeout: 60_000 }, () => {
    expect(closeOutsideScript(["'; evil"])).toBeNull(); const dir = mkdtempSync(join(tmpdir(), 'lantern-exit-')); writeFileSync(join(dir, 'close.ps1'), closeOutsideScript([1, 2, 3, 4].map(ID))!.replace(/^#Requires.*$/gm, ''));
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 'run.ps1'), ["function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }", `$global:on = @{ '${ID(1)}' = $true; '${ID(2)}' = $true; '${ID(3)}' = $true; '${ID(4)}' = $true }`,
      `function Get-MgUser { param($UserId, $Property) [pscustomobject]@{ Id = $UserId; DisplayName = "U$($UserId[-1])"; UserPrincipalName = $(if ($UserId -eq '${ID(2)}') { 'staff@x' } else { 'a_b.example#EXT#@x' }); AccountEnabled = $global:on[$UserId] } }`,
      `function Get-MgRoleManagementDirectoryRoleAssignment { param($Filter, [switch] $All) if ($Filter -like '*${ID(3)}*') { @{ Id = 'r' } }; if ($Filter -like '*${ID(4)}*') { throw 'denied' } }`,
      'function Update-MgUser { [CmdletBinding(SupportsShouldProcess)] param($UserId, [switch] $AccountEnabled) Write-Host "SET $($UserId[-1]) $AccountEnabled"; $global:on[$UserId] = [bool]$AccountEnabled }', 'function Revoke-MgUserSignInSession { [CmdletBinding(SupportsShouldProcess)] param($UserId) Write-Host "END $($UserId[-1])" }',
      `'#dry'; & '${dir}/close.ps1' -WhatIf 3>&1`, `'#off'; & '${dir}/close.ps1' -Confirm:$false 3>&1`, `'#undo'; & '${dir}/close.ps1' -Undo -Confirm:$false 3>&1`].join('\n'));
    const parts = Object.fromEntries(execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split(/^#/m).slice(1).map((x) => [x.split('\n')[0]!.trim(), x]));
    expect(parts.dry).toContain('What if'); expect(parts.dry).not.toContain('SET'); expect(parts.off!.match(/SET .*/g)).toEqual(['SET 1 False']); expect(parts.off).toContain('END 1'); expect(parts.off).toContain('does not come from outside'); expect(parts.off).toContain('has an admin role'); expect(parts.off).toContain('1 failed'); expect(parts.undo!.match(/SET .*/g)).toEqual(['SET 1 True']); expect(parts.undo).not.toContain('END');
  });
});
