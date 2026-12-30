import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type CaPolicy, type Datasets, emergencyAccess, takeover } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const account = (i: number, x: object = {}) => ({ id: guid(i), displayName: `P${i}`, userPrincipalName: `p${i}@x.onmicrosoft.com`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(40), ...x });
const rule = (x: Partial<CaPolicy> = {}): CaPolicy => ({ id: 'p', displayName: 'MFA', state: 'enabled', includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, ...x });
const mfa = (i: number, methods = ['fido2SecurityKey']) => ({ id: guid(i), userPrincipalName: '', isAdmin: true, isMfaRegistered: methods.length > 0, isMfaCapable: true, isPasswordlessCapable: true, methods });
const role = (i: number, scope = '/') => ({ id: `r${i}`, principalId: guid(i), principalName: '', principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope });
function make(users: object[], caPolicies: object[], methods: object[], roles: object[]): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({ users, caPolicies, mfaRegistration: methods, roleAssignments: roles, groups: [], policyGroups: [] })) d[k] = { ...d[k], status: 'ok', data };
  return d as unknown as Datasets;
}
const ask = (d: Datasets) => emergencyAccess(d, now)!;

describe('emergency access', () => {
  it('knows a ready account, and leaves ordinary administrators out', () => {
    const e = ask(make([account(1), account(2), account(3)], [rule({ excludeUsers: [guid(1)] })], [mfa(1), mfa(2)], [role(1), role(2)]));
    expect(e.accounts).toMatchObject([{ name: 'P1', state: 'Ready', why: 'Listed as an exception from "MFA"', must: [], should: [] }]); expect(e).toMatchObject({ ready: 1, others: 1, gaps: [] }); expect(e.query).toContain(`"${guid(1)}"`); expect(e.query).not.toContain(guid(2));
  });
  it('says what can lock the account out too', () => {
    const e = ask(make([account(1, { onPremisesSyncEnabled: true, userPrincipalName: 'p@x.example' })], [rule({ excludeUsers: [guid(1)] }), rule({ id: 'b', displayName: 'Block countries', grantControls: ['block'], narrowed: true })], [mfa(1, [])], [role(1)])).accounts[0]!;
    expect(e.state).toBe('Not ready'); expect(e.must.join()).toMatch(/"Block countries".*local Active Directory.*passkey/); expect(e.should.join()).toContain('needs x.example');
  });
  it('ignores policies that cannot stop an administrator in a browser', () => {
    const harmless = [{ clientAppTypes: ['other'] }, { transferMethods: ['deviceCodeFlow'] }, { includeApps: ['Office365'] }, { state: 'enabledForReportingButNotEnforced' as const }, { grantControls: [] }].map((x, i) => rule({ id: String(i), ...x }));
    expect(ask(make([account(1)], [rule({ excludeUsers: [guid(1)] }), ...harmless], [mfa(1)], [role(1)])).accounts[0]!.state).toBe('Ready');
    expect(ask(make([account(1)], [rule({ excludeUsers: [guid(1)] }), rule({ id: 'x', includeApps: ['MicrosoftAdminPortals'] })], [mfa(1)], [role(1)])).accounts[0]!.state).toBe('Not ready');
  });
  it('asks for a test when it is unused, and asks about daily use', () => {
    const e = ask(make([account(1, { lastSignIn: null }), account(2, { lastSignIn: ago(120) }), account(3, { lastSignIn: ago(2) }), account(4, { displayName: 'Break glass', lastSignIn: ago(30) })], [rule({ excludeUsers: [1, 2, 3].map(guid) })], [1, 2, 3, 4].map((i) => mfa(i)), [1, 2, 3, 4].map((i) => role(i))));
    const of = (n: string) => e.accounts.find((a) => a.name === n)!; expect(of('P1').should[0]).toContain('No sign-in is recorded'); expect(of('P2').should[0]).toContain('120 days'); expect(of('P3').should[0]).toContain('daily work'); expect(of('Break glass').state).toBe('Not ready'); expect(e.ready).toBe(3);
  });
  it('leaves out guests, disabled accounts and roles for a part of the tenant', () => {
    expect(ask(make([account(1, { userType: 'Guest' }), account(2, { accountEnabled: false }), account(3)], [rule({ excludeUsers: [1, 2, 3].map(guid) })], [], [role(1), role(2), role(3, '/administrativeUnits/1')])).accounts).toEqual([]);
  });
  it('never calls an account ready when something could not be read', () => {
    const d = make([account(1)], [rule({ excludeUsers: [guid(1)] }), rule({ id: 'g', displayName: 'Hidden', excludeGroups: ['x'] })], [mfa(1)], [role(1)]); expect(ask(d).accounts[0]).toMatchObject({ state: 'Not ready' }); expect(ask(d).accounts[0]!.must[0]).toContain('could not be read');
    d.caPolicies.data!.pop(); d.mfaRegistration = { ...d.mfaRegistration, status: 'unlicensed', data: null }; expect(ask(d).accounts[0]).toMatchObject({ state: 'Nearly ready', should: [expect.stringContaining('methods could not be read')] });
    d.users = { ...d.users, status: 'partial', data: [account(1, { lastSignIn: undefined })] } as never; expect(ask(d).accounts[0]!.should.join()).toContain('Sign-ins could not be read');
    for (const k of ['users', 'roleAssignments', 'caPolicies'] as const) { const x = structuredClone(d); x[k] = { ...x[k], status: 'forbidden', data: null } as never; expect(emergencyAccess(x, now)).toBeNull(); }
  });
  it('says in the takeover view when a password is enough', () => {
    const d = make([account(1)], [], [mfa(1)], [role(1)]), text = () => takeover(d, `user:${guid(1)}`, now, 90)!.weak.map((w) => w.text).join(); expect(text()).toContain('No policy asks this account for more than a password');
    d.caPolicies = { ...d.caPolicies, data: [rule()] }; expect(text()).not.toContain('No policy asks');
  });
});
