import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, waysAround } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), base = generateDatasets(PROFILES[1]!, now), ok = (data: unknown) => ({ status: 'ok', data }), no = { status: 'forbidden', data: null };
const GA = '62e90394-69f5-4237-9190-012177145e10', CA = 'b1be1c3e-b65d-4f19-8427-f6fa0d97feb9', TEAMS = '69091246-20e8-4a56-aa4d-066075b2a7a8', INTUNE = '3a2c62db-5318-420d-8d74-23affee5d9d5', USER = 'fe930be7-5e62-47db-91af-98c3a49a38b1', MFA = 'Require MFA';
const user = (id: string, x = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@northfield.example`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const policy = (x = {}) => ({ ...base.caPolicies.data![0]!, id: 'p', displayName: MFA, state: 'enabled', includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: ['g'], ...x });
const team = (x = {}) => ({ id: 'g', displayName: 'Scanners', visibility: 'Private', ownerCount: 1, memberCount: 2, guestIds: [], memberIds: ['ann', 'bo'], ownerIds: ['root'], sensitivityLabel: null, isTeam: true, ...x });
const group = (x = {}) => ({ id: 'g', displayName: 'MFA exceptions', memberIds: ['ann'], kind: 'security', visibility: null, ownerIds: [], dynamic: false, synced: false, locked: false, ...x });
const role = (principalId: string, roleId: string, x = {}) => ({ id: principalId + roleId, principalId, principalName: '', principalType: 'user', roleId, roleName: roleId.slice(0, 4), scope: '/', ...x });
const app = (id: string, applicationPermissions: string[], x = {}) => ({ id, appId: `a-${id}`, displayName: id, publisher: null, verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: true, applicationPermissions, tenantWideScopes: [], ...x });
const USERS = [user('ann'), user('bo'), user('root'), user('guest', { userType: 'Guest' }), user('off', { accountEnabled: false })];
const data = (x: Record<string, unknown> = {}) => ({ ...base, users: ok(USERS), caPolicies: ok([policy()]), groups: ok([]), policyGroups: ok([]), servicePrincipals: ok([]), appSignIns: ok([]), roleAssignments: ok([role('root', GA)]), ...x }) as unknown as Datasets;
const of = (x: Record<string, unknown> = {}) => waysAround(data(x), now, 90)!, first = (x: Record<string, unknown>) => of(x).groups[0]!, sec = (g = {}, x = {}) => first({ policyGroups: ok([group(g)]), ...x }), who = (x: Record<string, unknown>) => Object.fromEntries(of(x).changers.map((c) => [c.id, c.can]));

describe('ways around the sign-in policies', () => {
  it('puts a public group that lets people out first', () => {
    expect(first({ groups: ok([team({ visibility: 'Public' })]) })).toMatchObject({ level: 'High', type: 'Team', start: 'group:g', out: [MFA], members: 2, why: expect.stringContaining('anyone here can join') });
    expect(first({ groups: ok([team({ visibility: 'Public' })]), caPolicies: ok([policy({ state: 'enabledForReportingButNotEnforced' })]) })).toMatchObject({ level: 'Medium', trial: true });
    expect(of({ groups: ok([team({ visibility: 'Public' })]), caPolicies: ok([policy({ state: 'disabled' })]) }).groups).toEqual([]); expect(sec({ kind: 'm365', visibility: 'Public' })).toMatchObject({ level: 'High', start: null });
  });
  it('knows owners who could let someone out', () => {
    expect(sec({ ownerIds: ['ann'] })).toMatchObject({ level: 'Medium', why: expect.stringContaining('Name ann owns it') }); expect(sec({ ownerIds: ['guest'] }).level).toBe('High'); expect(sec({ ownerIds: ['root', 'off'] })).toMatchObject({ level: 'Low', owners: [{ id: 'root' }] });
    expect(sec({ ownerIds: ['some-app'] }).why).toContain('An app owns it');
  });
  it('never calls it safe when something is not known', () => {
    expect(sec({ kind: undefined, ownerIds: undefined }).level).toBe('Not known'); expect(sec({ ownerIds: undefined })).toMatchObject({ level: 'Not known', owners: null }); expect(sec({ ownerIds: ['gone'] }, { users: { status: 'partial', data: USERS } })).toMatchObject({ level: 'Not known', owners: null }); expect(sec({ ownerIds: ['root'] }, { users: no }).level).toBe('Not known');
    expect(of()).toMatchObject({ groups: [{ level: 'Not known', members: null, name: 'Group without a readable name' }], gaps: ['1 group in the policies could not be read.'] }); expect(sec({ synced: true }).level).toBe('Not known'); expect(waysAround(data({ caPolicies: no }), now, 90)).toBeNull(); expect(of({ roleAssignments: no }).gaps.join()).toContain('not complete');
  });
  it('sees rules, and groups that a policy only covers people through', () => {
    expect(sec({ dynamic: true }).why).toContain('A rule decides'); const only = { caPolicies: ok([policy({ includeUsers: [], includeGroups: ['g'], excludeGroups: [] })]) };
    expect(first({ groups: ok([team()]), ...only })).toMatchObject({ level: 'Medium', out: [], only: [MFA], why: expect.stringContaining('can leave it') }); expect(sec({}, only).level).toBe('Low'); expect(sec({ ownerIds: ['ann'] }, only).why).toContain('take people out');
    expect(of({ caPolicies: ok([policy({ includeGroups: ['g'], excludeGroups: [] })]) }).groups).toEqual([]); expect(of({ policyGroups: ok([group({ displayName: 'Deleted group', memberIds: [] })]) }).groups).toEqual([]);
  });
  it('lists who can change the rules, by the kind of group', () => {
    const roles = ok([role('root', GA), role('ann', TEAMS), role('bo', INTUNE), role('guest', CA), role('off', GA)]), x = { roleAssignments: roles };
    expect(who({ ...x, groups: ok([team()]) })).toEqual({ root: 'Policies and groups', ann: 'Groups', guest: 'Policies' }); expect(who({ ...x, policyGroups: ok([group()]) })).toEqual({ root: 'Policies and groups', bo: 'Groups', guest: 'Policies' });
    expect(who({ ...x, policyGroups: ok([group({ locked: true })]) })).toEqual({ root: 'Policies and groups', guest: 'Policies' }); expect(who({ ...x, caPolicies: ok([policy({ excludeGroups: [] })]) })).toEqual({ root: 'Policies', guest: 'Policies' });
    expect(who({ roleAssignments: ok([role('team', USER, { principalType: 'group' }), role('ann', CA, { scope: '/administrativeUnits/1' })]), policyGroups: ok([group(), group({ id: 'team', memberIds: ['bo'] })]) })).toEqual({ bo: 'Groups' });
    expect(of({ roleAssignments: ok([role('dark', USER, { principalType: 'group' }), role('ann', CA, { scope: '/administrativeUnits/1' })]), policyGroups: ok([group()]) }).gaps).toEqual(['1 role is given to a group whose members could not be read.', '1 role that only covers a part of the tenant is not counted.']);
  });
  it('counts apps, but not the ones from Microsoft or that are turned off', () => {
    const x = { roleAssignments: ok([]), policyGroups: ok([group()]), servicePrincipals: ok([app('all', ['AppRoleAssignment.ReadWrite.All']), app('rules', ['Policy.ReadWrite.ConditionalAccess']), app('people', ['GroupMember.ReadWrite.All']), app('mail', ['Mail.Read']), app('ms', ['Group.ReadWrite.All'], { microsoftFirstParty: true }), app('dead', ['Group.ReadWrite.All'], { accountEnabled: false })]), appSignIns: ok([{ appId: 'a-rules', asApp: null, forUser: null, last: '2026-12-30T00:00:00Z' }]) };
    expect(who(x)).toEqual({ all: 'Policies and groups', rules: 'Policies', people: 'Groups' }); expect(Object.fromEntries(of(x).changers.map((c) => [c.id, !!c.weak]))).toEqual({ all: true, rules: false, people: true }); expect(of({ ...x, appSignIns: no }).changers.every((c) => !c.weak)).toBe(true);
  });
  it('says what is weak with a person, but leaves emergency accounts alone', () => {
    const weak = (u: object, x = {}) => of({ users: ok([user('root', u)]), policyGroups: ok([group({ memberIds: [] })]), ...x }).changers[0]!.weak;
    expect(weak({})).toBeNull(); expect(weak({ externalUserState: 'PendingAcceptance' })).toContain('never accepted'); expect(weak({ lastSignIn: '2026-01-01T00:00:00Z' })).toBe('Not used for 364 days'); expect(weak({}, { policyGroups: ok([group({ memberIds: ['root'] })]), securityDefaults: ok({ isEnabled: false }) })).toBe('Can sign in with only a password'); expect(weak({ kind: 'emergency', lastSignIn: null })).toBeNull();
  });
  it('has an example in the demo, in plain words', () => {
    const r = waysAround(generateDatasets(PROFILES[0]!, now), now, 90)!; expect(r.groups.map((g) => g.level)).toEqual(['High', 'Medium']); expect(JSON.stringify(r)).not.toMatch(/[—!]/);
  });
});
