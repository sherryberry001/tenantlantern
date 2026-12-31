import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, keyPeople } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', EX = '29232cdf-9323-42fd-ade2-1d097af3e4de', base = generateDatasets(PROFILES[1]!, now), ok = (data: unknown) => ({ status: 'ok', data }), no = { status: 'forbidden', data: null };
const user = (id: string, x = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@northfield.example`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const team = (name: string, ownerIds: string[], memberIds: string[] = ownerIds) => ({ id: `g-${name}`, displayName: name, visibility: 'Private', ownerCount: ownerIds.length, memberCount: memberIds.length, guestIds: [], memberIds, ownerIds, sensitivityLabel: null, isTeam: true });
const app = (name: string, ownerIds: string[] | undefined, ends = '2028-01-01T00:00:00Z') => ({ id: `r-${name}`, appId: `a-${name}`, displayName: name, createdDateTime: '2020-01-01T00:00:00Z', ownerCount: 1, ownerIds, credentials: [{ keyId: 'k', type: 'secret', startDateTime: '2026-01-01T00:00:00Z', endDateTime: ends }] });
const role = (principalId: string, roleId = GA, x = {}) => ({ id: principalId + roleId, principalId, principalName: '', principalType: 'user', roleId, roleName: roleId === GA ? 'Global Administrator' : 'Exchange Administrator', scope: '/', ...x });
const USERS = [user('ann'), user('bo'), user('cia'), user('off', { accountEnabled: false }), user('idle', { lastSignIn: '2025-01-01T00:00:00Z' }), user('sys', { kind: 'service' })];
const data = (x: Record<string, unknown> = {}) => ({ ...base, users: ok(USERS), groups: ok([]), applications: ok([]), servicePrincipals: ok([]), appSignIns: ok([{ appId: 'a-Sync', asApp: '2026-12-30T00:00:00Z', forUser: null }]), roleAssignments: ok([]), ...x }) as unknown as Datasets;
const of = (x: Record<string, unknown> = {}) => keyPeople(data(x), now, 90)!, ann = (x: Record<string, unknown>) => of(x).rows.find((r) => r.id === 'ann');

describe('what depends on one person', () => {
  it('counts only owners who are still around', () => {
    for (const other of ['off', 'idle', 'sys', 'gone']) { expect(ann({ groups: ok([team('Sales', ['ann', other])]) })?.teams, other).toHaveLength(1); expect(ann({ applications: ok([app('Sync', ['ann', other])]) })?.apps, other).toHaveLength(1); }
    expect(of({ groups: ok([team('Sales', ['ann', 'bo']), team('Empty', ['off'])]), applications: ok([app('Sync', ['ann', 'bo']), app('Lost', ['off'])]) }).rows).toEqual([]); expect(of({ groups: ok([team('All Company', ['ann'])]) }).rows).toEqual([]);
  });
  it('puts the only Global Administrator first', () => {
    const r = of({ roleAssignments: ok([role('ann'), role('off'), role('bo', EX)]), groups: ok([team('Sales', ['cia'])]) }); expect(r.rows[0]).toMatchObject({ id: 'ann', level: 'High', worst: expect.stringContaining('Nobody else can change') }); expect(r.rows.find((x) => x.id === 'bo')).toMatchObject({ level: 'Low', roles: [{ covered: true }] });
    const both = ann({ roleAssignments: ok([role('ann'), role('ann', EX)]) })!; expect(both.roles.map((x) => [x.name, x.covered])).toEqual([['Global Administrator', false], ['Exchange Administrator', false]]);
    expect(ann({ users: ok([...USERS, user('safe', { kind: 'emergency' })]), roleAssignments: ok([role('ann'), role('safe')]) })!.worst).toContain('Only an emergency account'); expect(of({ roleAssignments: ok([role('ann'), role('bo')]) }).rows).toEqual([]);
  });
  it('never says alone when a role is not fully known', () => {
    const roles = [role('ann')]; expect(of({ roleAssignments: { status: 'partial', data: roles } })).toMatchObject({ rows: [], gaps: [expect.stringContaining('nobody is shown as the only one')] }); expect(of({ users: { status: 'partial', data: USERS }, roleAssignments: ok(roles) }).rows).toEqual([]);
    expect(of({ roleAssignments: ok([...roles, role('g', GA, { principalType: 'group' })]) })).toMatchObject({ rows: [], gaps: [expect.stringContaining('1 admin role is given through a group')] }); expect(of({ roleAssignments: ok([role('ann', GA, { scope: '/administrativeUnits/1' })]) }).rows).toEqual([]);
  });
  it('warns about an app that stops soon, if it is used', () => {
    expect(ann({ applications: ok([app('Sync', ['ann'], '2027-02-01T00:00:00Z')]) })).toMatchObject({ level: 'High', worst: 'Sync stops on 2027-02-01 if nobody renews it', apps: [{ soon: true, used: true }] }); expect(ann({ applications: ok([app('Old', ['ann'], '2027-02-01T00:00:00Z')]) })).toMatchObject({ level: 'Low', apps: [{ soon: false, used: false }] });
    expect(ann({ applications: ok([app('Old', ['ann'], '2027-02-01T00:00:00Z')]), appSignIns: no })).toMatchObject({ level: 'High', apps: [{ used: null }] }); expect(ann({ applications: ok([app('Sync', ['ann'])]) })!.level).toBe('Medium'); expect(of({ applications: ok([app('Sync', ['ann'], '2026-01-01T00:00:00Z')]) }).rows).toEqual([]);
    expect(of({ applications: ok([app('Sync', undefined)]) }).gaps[0]).toContain('owners of 1 app could not be read'); expect(of({ applications: ok([app('Sync', ['ann'])]), servicePrincipals: ok([{ id: 's', appId: 'a-Sync', accountEnabled: false }]) }).rows).toEqual([]);
  });
  it('finds who knows the same teams, and counts what the first few hold', () => {
    const r = of({ groups: ok([team('One', ['ann'], ['ann', 'bo', 'cia', 'off']), team('Two', ['ann'], ['ann', 'cia']), team('Three', ['bo'])]) }); expect(r.rows[0]).toMatchObject({ id: 'ann', standIn: { id: 'cia', teams: 2 } }); expect(r.top).toEqual({ people: 2, teams: 3, of: 3 });
  });
  it('calls it a lot when one person holds many things', () => { expect(ann({ groups: ok(Array.from({ length: 7 }, (_, i) => team(`T${i}`, ['ann']))), applications: ok([app('Sync', ['ann'])]) })).toMatchObject({ level: 'High', worst: 'Alone with 7 teams and groups, 1 app' }); });
  it('writes a note without hiding what is missing', () => {
    const x = { groups: ok([team('Sales', ['ann'])]), applications: ok([app('Sync', ['ann'])]) }, en = ann(x)!.message, sv = keyPeople(data(x), now, 90, 'sv')!.rows[0]!.message; expect(en).toContain('- Sync, stops on 1 January 2028 if nobody renews it\n  What is it used for:'); expect(en).toContain('TEAMS AND GROUPS THAT ONLY YOU OWN'); expect(en).not.toContain('ROLES'); expect(sv).toContain('Vem kan ta över:'); expect(en + sv).not.toMatch(/[—!]|\n\n\n/);
    expect(keyPeople(data({ users: no }), now, 90)).toBeNull(); expect(of({ groups: no, applications: no }).gaps).toHaveLength(2); expect(keyPeople(data({ groups: no, applications: no, roleAssignments: no }), now, 90)).toBeNull();
  });
});
