import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessChanges, type CaPolicy, collectLive, type Datasets, GraphClient, signInProtection } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10';
const account = (id: string, x: object = {}) => ({ id, displayName: id, userPrincipalName: `${id}@example.com`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: now.toISOString(), ...x });
const guest = (id: string) => account(id, { userType: 'Guest', externalUserState: 'Accepted' });
const rule = (x: Partial<CaPolicy> = {}): CaPolicy => ({ id: 'p', displayName: 'MFA', state: 'enabled', includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, limits: [], excludeRoles: [], guests: { include: null, exclude: null }, ...x });
const inGroup = (id: string, memberIds: string[] | null) => ({ id, displayName: `Group ${id}`, memberIds });
const admin = (id: string, scope = '/') => ({ id: `r${id}`, principalId: id, principalName: id, principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope });
function make(x: Partial<Record<'users' | 'caPolicies' | 'policyGroups' | 'roleAssignments' | 'mfaRegistration' | 'groups', object[]>>): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({ groups: [], policyGroups: [], roleAssignments: [], mfaRegistration: [], ...x })) d[k] = { ...d[k], status: 'ok', data };
  return d as unknown as Datasets;
}
const ask = (d: Datasets) => signInProtection(d)!, says = (d: Datasets) => Object.fromEntries(ask(d).rows.map((r) => [r.id, r.protection])), why = (d: Datasets, id: string) => ask(d).rows.find((r) => r.id === id)!.why;

describe('sign-in protection', () => {
  it('covers people by name, group and role, and lets exceptions win', () => {
    const users = ['a', 'b', 'c', 'd', 'e'].map((x) => account(x));
    const d = make({ users, caPolicies: [rule({ includeUsers: ['a'], includeGroups: ['g'], includeRoles: [GA], excludeUsers: ['e'], excludeGroups: ['x'] })], policyGroups: [inGroup('g', ['b', 'd', 'e']), inGroup('x', ['d'])], roleAssignments: [admin('c')] });
    expect(says(d)).toEqual({ a: 'Protected', b: 'Protected', c: 'Protected', d: 'Not protected', e: 'Not protected' });
    expect(why(d, 'd')).toBe('Exception from "MFA" through the group Group x'); expect(why(d, 'e')).toBe('Exception from "MFA" by name'); expect(ask(d).exceptions).toBe(true);
    expect(says(make({ users: [account('c')], caPolicies: [rule({ includeUsers: [], includeRoles: [GA] })], roleAssignments: [admin('c', '/administrativeUnits/1')] }))).toEqual({ c: 'Not protected' });
    expect(why(make({ users: [account('c')], caPolicies: [rule({ excludeRoles: [GA] })], roleAssignments: [admin('c')] }), 'c')).toContain('through the role Global Administrator');
  });
  it('says not known when a group or the roles could not be read', () => {
    const users = [account('a'), account('b')];
    for (const p of [rule({ excludeGroups: ['x'] }), rule({ includeUsers: [], includeGroups: ['x'] })]) expect(says(make({ users, caPolicies: [p], policyGroups: [inGroup('x', null)] }))).toEqual({ a: 'Not known', b: 'Not known' });
    const d = make({ users, caPolicies: [rule({ includeUsers: [], includeRoles: [GA] })] }); d.roleAssignments = { ...d.roleAssignments, status: 'forbidden', data: null }; expect(says(d)).toEqual({ a: 'Not known', b: 'Not known' });
    const old = make({ users, caPolicies: [rule({ excludeGroups: ['x'] })] }); delete (old as Partial<Datasets>).policyGroups; expect(says(old)).toEqual({ a: 'Not known', b: 'Not known' });
    const blind = make({ users, caPolicies: [] }); blind.securityDefaults = { ...blind.securityDefaults, status: 'error', data: null }; expect(says(blind)).toEqual({ a: 'Not known', b: 'Not known' });
    blind.caPolicies = { ...blind.caPolicies, status: 'forbidden', data: null }; expect(signInProtection(blind)).toBeNull();
  });
  it('does not call a policy with holes full protection', () => {
    const one = (x: Partial<CaPolicy>) => { const d = make({ users: [account('a')], caPolicies: [rule(x)] }); return [says(d).a, why(d, 'a')]; };
    expect(one({ includeApps: ['Office365', 'x'] })).toEqual(['Partly', '"MFA" asks for MFA, but only for Office 365 and 1 other app']); expect(one({ excludeApps: ['x'], narrowed: true })[1]).toContain('not for 1 app');
    expect(one({ narrowed: true, limits: ['some places'] })[1]).toContain('only for some places'); expect(one({ narrowed: true, limits: undefined })[0]).toBe('Partly'); expect(one({ signInRiskLevels: ['high'] })[1]).toContain('sees a risk'); expect(one({ clientAppTypes: ['browser'] })[0]).toBe('Partly');
    expect(one({ state: 'enabledForReportingButNotEnforced' })).toEqual(['Not protected', '"MFA" would cover it, but only reports']); expect(one({ state: 'disabled' })[0]).toBe('Not protected');
    for (const x of [{ grantControls: ['mfa', 'approvedApplication'] }, { grantControls: ['termsOfUse'] }, { includeApps: [] }, { transferMethods: ['deviceCodeFlow'], grantControls: ['block'] }, { clientAppTypes: ['other'], grantControls: ['block'] }]) expect(one(x)[0], JSON.stringify(x)).toBe('Not protected');
    expect(one({ grantControls: ['mfa', 'approvedApplication'], grantOperator: 'AND' })[0]).toBe('Protected'); expect(one({ grantControls: ['mfa', 'compliantDevice'] })[1]).toContain('MFA or a managed device'); expect(one({ grantControls: [], authenticationStrength: 'Phishing-resistant MFA' })[0]).toBe('Protected');
  });
  it('knows guests from members, and is careful with some guests', () => {
    const users = [account('a'), guest('g'), account('e', { userPrincipalName: 'e_x.com#EXT#@example.com' })], run = (x: Partial<CaPolicy>) => says(make({ users, caPolicies: [rule(x)] }));
    expect(run({ includeUsers: [], narrowed: true, guests: { include: 'all', exclude: null } })).toEqual({ a: 'Not protected', g: 'Protected', e: 'Not known' }); expect(run({ includeUsers: [], narrowed: true, guests: { include: 'some', exclude: null } }).g).toBe('Not known');
    expect(run({ narrowed: true, guests: { include: null, exclude: 'all' } })).toEqual({ a: 'Protected', g: 'Not protected', e: 'Not known' }); expect(run({ includeUsers: ['GuestsOrExternalUsers'] })).toEqual({ a: 'Not protected', g: 'Protected', e: 'Not protected' });
  });
  it('puts the worst first and counts the reasons', () => {
    const d = make({ users: [account('a'), account('b'), account('c'), account('off', { accountEnabled: false }), account('p', { userType: 'Guest', externalUserState: 'PendingAcceptance' })], caPolicies: [rule({ excludeUsers: ['a', 'b'] })], roleAssignments: [admin('b')], mfaRegistration: [{ id: 'c', userPrincipalName: 'c', isAdmin: false, isMfaRegistered: false, isMfaCapable: false, isPasswordlessCapable: false, methods: [] }] }), r = ask(d);
    expect(r.rows.map((x) => x.id)).toEqual(['b', 'a', 'c']); expect(r.holes).toEqual([{ why: 'Exception from "MFA" by name', people: 2, admins: 1 }]); expect(r.unregistered).toBe(1);
    d.securityDefaults = { ...d.securityDefaults, data: { isEnabled: true } }; expect(ask(d).count).toMatchObject({ Protected: 3, 'Not protected': 0 });
  });
  it('leaves the sync account alone, and counts one reason once', () => {
    const d = make({ users: [account('s'), account('a'), account('b')], caPolicies: [rule({ excludeUsers: ['s', 'a', 'b'] }), rule({ id: 'q', displayName: 'Azure', includeApps: ['x'], excludeUsers: ['b'] })], roleAssignments: [{ ...admin('s'), roleId: 'd29b2b05-8046-44ba-8758-1e26182fcf32', roleName: 'Directory Synchronization Accounts' }] });
    expect(why(d, 's')).toContain('Leave it as an exception'); expect(says(d)).toMatchObject({ a: 'Partly', b: 'Not protected' }); expect(ask(d).holes.map((h) => h.people)).toEqual([2, 1]);
  });
  it('tells when someone joins a group that is an exception, but not when old data lacks details', () => {
    const users = [account('a'), account('b')], one = (ids: string[], x: Partial<CaPolicy> = {}) => make({ users, caPolicies: [rule({ excludeGroups: ['x'], ...x })], policyGroups: [inGroup('x', ids)] }), found = (a: Datasets, b: Datasets) => accessChanges(a, b).changes.filter((c) => /polic/i.test(c.what)).map((c) => [c.what, c.detail]);
    expect(found(one(['a']), one(['a', 'b']))).toEqual([['New exception in a policy', 'b, through Group x']]);
    const old = one([], { limits: undefined, excludeRoles: undefined, guests: undefined }); delete (old as Partial<Datasets>).policyGroups; expect(found(old, one(['a']))).toEqual([]); expect(found(one([]), one([], { excludeRoles: [GA] }))).toMatchObject([['Policy settings changed', expect.anything()]]);
  });
  it('reads the groups in the policies, and tells a deleted group from an unreadable one', async () => {
    const f = async (u: unknown) => {
      const s = String(u), out = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
      if (s.includes('/conditionalAccess/')) return out({ value: [{ id: '1', displayName: 'x', state: 'enabled', conditions: { users: { includeUsers: ['All'], excludeGroups: ['ok', 'gone', 'shut'], excludeRoles: ['r'], excludeGuestsOrExternalUsers: { guestOrExternalUserTypes: 'internalGuest,b2bCollaborationGuest', externalTenants: { membershipKind: 'all' } } }, applications: { includeApplications: ['All'] }, clientAppTypes: ['all'], locations: { includeLocations: ['All'], excludeLocations: ['AllTrusted'] } } }] });
      if (s.includes('/groups/gone')) return out({ error: { code: 'Request_ResourceNotFound', message: 'x' } }, 404); if (s.includes('/groups/shut')) return out({ error: { code: 'Denied', message: 'x' } }, 403);
      return s.includes('/groups/ok/transitive') ? out({ value: [{ id: 'u' }] }) : s.includes('/groups/ok') ? out({ id: 'ok', displayName: 'Ok' }) : out({ value: [] });
    };
    const d = await collectLive(new GraphClient({ getToken: async () => 't', fetch: f as unknown as typeof fetch, sleep: async () => {} }), ['core']);
    expect(d.policyGroups).toMatchObject({ status: 'partial', data: [{ displayName: 'Ok', memberIds: ['u'] }, { displayName: 'Deleted group', memberIds: [] }, { memberIds: null }] });
    expect(d.caPolicies.data![0]).toMatchObject({ limits: ['some places'], excludeRoles: ['r'], guests: { include: null, exclude: 'all' } });
  });
});
