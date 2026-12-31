import { describe, expect, it } from 'vitest';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { type Datasets, type DirectoryUser, leaverPlan, otherAccounts, samePeople } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), base = generateDatasets(PROFILES[1]!, now);
let i = 0; const user = (displayName: string, address: string, x: Partial<DirectoryUser> = {}): DirectoryUser => ({ id: `u${++i}`, displayName, userPrincipalName: address, userType: address.includes('#EXT#') ? 'Guest' : 'Member', accountEnabled: true, createdDateTime: '2024-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const guest = (name: string, at: string, x: Partial<DirectoryUser> = {}) => user(name, `${at.replace('@', '_')}#EXT#@t.onmicrosoft.com`, { externalUserState: 'Accepted', ...x });
const data = (users: DirectoryUser[], admins: DirectoryUser[] = []): Datasets => ({ ...base, organisation: { ...base.organisation, data: { id: 'o', displayName: 'Northfield Ltd', domains: ['northfield.example'] } }, users: { ...base.users, status: 'ok', data: users }, groups: { ...base.groups, status: 'ok', data: [] }, roleAssignments: { ...base.roleAssignments, status: 'ok', data: admins.map((u) => ({ id: u.id, principalId: u.id, principalName: u.displayName, principalType: 'user' as const, roleId: 'x', roleName: 'User Administrator', scope: '/' })) } });
const rows = (users: DirectoryUser[], admins: DirectoryUser[] = []) => samePeople(data(users, admins), now, 90)!.rows, advice = (users: DirectoryUser[], admins: DirectoryUser[] = []) => rows(users, admins).map((r) => r.advice);
const anna = (x: Partial<DirectoryUser> = {}) => user('Anna Berg', 'anna.berg@northfield.example', x), off = { accountEnabled: false }, old = { lastSignIn: '2026-01-01T00:00:00Z' };

describe('people with several accounts', () => {
  it.each([['Berg, Anna', 'x1@northfield.example'], ['ADM Anna Berg', 'x2@northfield.example'], ['Anna Berg (Contoso)', 'x3@northfield.example'], ['Anna Berg - External', 'x4@northfield.example'], ['Anna Berg Northfield', 'x5@northfield.example'], ['Admin 1', 'adm-anna.berg@northfield.example'], ['Admin', 'admannaberg@northfield.example'], ['Anna Maria Berg', 'anna.berg2@northfield.example'], ['ÁNNA BERG', 'x6@northfield.example']])('sees that %s with %s is Anna Berg', (name, at) => { expect(rows([anna(), user(name, at)])).toHaveLength(1); });
  it.each([['Anna Holm', 'anna.holm@northfield.example'], ['Anna', 'anna@northfield.example'], ['Omar Karim', 'anna.berg@old.example'], ['IT Admin', 'it.admin@northfield.example'], ['Berg', 'berg@northfield.example']])('does not say that %s with %s is Anna Berg', (name, at) => { expect(rows([anna(), user(name, at)])).toEqual([]); });
  it.each(['package_26d6d38f-e12b-4263-b17d-20e3e546707f', 'Blue Room 1', 'On-Premises Directory Synchronization Service Account', 'IT Support'])('does not take %s for a person', (name) => { expect(rows([user(name, 'x1@northfield.example'), user(name, 'x2@northfield.example')])).toEqual([]); });
  it('does not mix up numbered rooms', () => { expect(rows([user('Blue Room', 'a@northfield.example'), user('Blue Room 2', 'b@northfield.example')])).toEqual([]); });
  it('reads Nordic letters in a name and an address as the same', () => { expect(rows([user('Björn Åström', 'x@northfield.example'), user('Admin', 'adm.bjorn.astrom@northfield.example')])[0]).toMatchObject({ advice: 'As it should be', byAddress: true, name: 'Björn Åström' }); expect(rows([user('Søren Ågård', 'x@northfield.example'), user('Soren Agard', 'y@northfield.example')])).toHaveLength(1); });
  it('puts an account that was left open first', () => {
    const g = guest('Anna Berg', 'anna.berg@contoso.example'), r = rows([user('Omar Karim', 'a@northfield.example'), guest('Omar Karim', 'omar@contoso.example'), anna(off), g]); expect(r.map((x) => x.advice)).toEqual(['Still open', 'Two ways in']); expect(r[0]!.look.id).toBe(g.id);
    expect(rows([anna(off), guest('Anna Berg', 'a@contoso.example', { externalUserState: 'PendingAcceptance' })])[0]!.why).toContain('can still be opened with the invitation');
  });
  it('says nothing when the rest is already closed', () => { expect(advice([anna(), guest('Anna Berg', 'a@contoso.example', off)])).toEqual([]); expect(advice([anna(off), guest('Anna Berg', 'a@contoso.example', off)])).toEqual([]); });
  it('says where a role should be', () => {
    const a = anna(), g = guest('Anna Berg', 'a@contoso.example'), adm = user('Admin Anna Berg', 'adm.anna@northfield.example');
    expect(advice([a, g], [g])).toEqual(['Role on a guest account']); expect(advice([a, adm], [a, adm])).toEqual(['Role on both']); expect(advice([a, adm], [adm])).toEqual(['As it should be']); expect(advice([a, { ...adm, ...old }], [adm])).toEqual(['As it should be']);
  });
  it('tells private addresses, replaced accounts and namesakes apart', () => {
    expect(advice([anna(), guest('Anna Berg', 'anna@gmail.com')])).toEqual(['Private address']); expect(advice([anna(), guest('Anna Berg', 'anna@contoso.example', old)])).toEqual(['Probably replaced']); expect(advice([anna(), user('Anna Berg', 'anna.berg2@northfield.example')])).toEqual(['Check who it is']);
    expect(advice([guest('Anna Berg', 'anna@contoso.example'), guest('Anna Berg', 'anna@fabrikam.example')])).toEqual(['Two ways in']); expect(advice([anna(), guest('Anna Berg', 'anna@contoso.example', { lastSignIn: undefined })])).toEqual(['Two ways in']);
  });
  it('leaves out accounts that someone has marked', () => { expect(rows([anna(), user('Anna Berg', 'x@northfield.example', { kind: 'test' })])).toEqual([]); });
  it('does not guess when data is missing', () => {
    const d = data([anna(), user('Admin Anna Berg', 'adm.anna@northfield.example')]); expect(samePeople({ ...d, users: { ...d.users, status: 'forbidden', data: null } } as never, now, 90)).toBeNull();
    const x = samePeople({ ...d, roleAssignments: { ...d.roleAssignments, status: 'error', data: null }, groups: { ...d.groups, status: 'error', data: null } } as never, now, 90)!; expect(x.gaps).toHaveLength(2); expect(x.rows[0]!.accounts[0]!.teams).toBeNull();
  });
  it('reminds of the other accounts when someone leaves', () => {
    const a = anna(), g = guest('Anna Berg', 'anna@gmail.com'), d = data([a, g, guest('Anna Berg', 'a@contoso.example', off)]); expect(otherAccounts(d, a.id).map((x) => x.start)).toEqual([`guest:${g.id}`]);
    expect(leaverPlan(d, `user:${a.id}`)!.steps.find((s) => s.title === 'Close their other accounts too')).toMatchObject({ urgent: true, items: [{ name: g.userPrincipalName }] }); expect(leaverPlan(data([a]), `user:${a.id}`)!.steps.some((s) => s.title.includes('other accounts'))).toBe(false);
  });
  it('is quick for a large tenant', () => { const l = 'abcdefghijklmnopqrstuvwxyz', w = (n: number) => `${l[n % 26]}${l[Math.floor(n / 26) % 26]}${l[Math.floor(n / 676) % 26]}`, many = Array.from({ length: 20_000 }, (_, k) => user(`First${w(k % 700)}x Last${w(k)}x`, `u${k}@northfield.example`)), t = performance.now(); samePeople(data(many), now, 90); expect(performance.now() - t).toBeLessThan(3000); });
});
