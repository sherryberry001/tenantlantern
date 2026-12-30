import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type CaPolicy, type Datasets, signInProtection, signInTest } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', ADMIN = 'MicrosoftAdminPortals';
const account = (id: string, x: object = {}) => ({ id, displayName: id, userPrincipalName: `${id}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: now.toISOString(), ...x });
const rule = (x: Partial<CaPolicy> = {}): CaPolicy => ({ id: x.displayName ?? 'p', displayName: 'P', state: 'enabled', includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, limits: [], excludeRoles: [], guests: { include: null, exclude: null }, session: [], ...x });
function make(caPolicies: CaPolicy[], x: { user?: object; methods?: string[]; defaults?: boolean } = {}): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>, methods = x.methods ?? ['fido2SecurityKey'];
  for (const [k, data] of Object.entries({ users: [account('a', x.user)], caPolicies, groups: [], policyGroups: [], securityDefaults: { isEnabled: !!x.defaults }, mfaRegistration: [{ id: 'a', userPrincipalName: '', isAdmin: false, isMfaRegistered: methods.length > 0, isMfaCapable: true, isPasswordlessCapable: false, methods }], roleAssignments: [{ id: 'r', principalId: 'a', principalName: '', principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope: '/' }] })) d[k] = { ...d[k], status: 'ok', data };
  return d as unknown as Datasets;
}
const ask = (...p: Parameters<typeof make>) => signInTest(make(...p), 'a')!, results = (...p: Parameters<typeof make>) => ask(...p).ways.map((w) => w.result), fit = (p: Partial<CaPolicy>) => ask([rule(p)]).policies[0]!;
const MORE = 'Asks for more', PASS = 'Password is enough', NO = 'Blocked', DARK = 'Not known';

describe('signing in', () => {
  it('follows a policy for everyone through every way in', () => {
    expect(results([rule()])).toEqual([MORE, MORE, MORE, NO, MORE]); expect(results([])).toEqual([PASS, PASS, MORE, PASS, PASS]); expect(results([rule({ state: 'disabled' }), rule({ state: 'enabledForReportingButNotEnforced' })])).toEqual([PASS, PASS, MORE, PASS, PASS]);
    expect(ask([rule()]).ways[4]!.detail).toContain('tricked'); expect(ask([]).ways[2]!).toMatchObject({ detail: expect.stringContaining('Microsoft asks for it'), by: [] });
  });
  it('keeps apps, programs and device codes apart', () => {
    expect(results([rule({ grantControls: ['block'], clientAppTypes: ['exchangeActiveSync', 'other'] })])).toEqual([PASS, PASS, MORE, NO, PASS]); expect(results([rule({ grantControls: ['block'], transferMethods: ['deviceCodeFlow'] })])).toEqual([PASS, PASS, MORE, PASS, NO]);
    expect(results([rule({ includeApps: ['Office365'] })])).toEqual([PASS, MORE, MORE, NO, PASS]); expect(results([rule({ excludeApps: ['Office365'] })])).toEqual([MORE, PASS, MORE, PASS, MORE]); expect(results([rule({ grantControls: ['block'], includeApps: [ADMIN] })])).toEqual([PASS, PASS, NO, PASS, PASS]);
  });
  it('adds demands together without repeating them', () => {
    const says = (...p: Partial<CaPolicy>[]) => ask(p.map((x, i) => rule({ displayName: `P${i}`, ...x }))).ways[0]!.detail;
    expect(says({}, {})).toBe('MFA'); expect(says({}, { grantControls: ['compliantDevice'] })).toBe('MFA and a compliant device'); expect(says({}, { grantControls: ['mfa', 'compliantDevice'] })).toBe('MFA'); expect(says({ grantControls: ['mfa', 'compliantDevice'] })).toBe('MFA or a compliant device'); expect(says({ grantControls: ['mfa', 'compliantDevice'], grantOperator: 'AND' })).toBe('MFA and a compliant device');
    expect(says({}, { grantControls: [], authenticationStrength: 'Phishing-resistant MFA' })).toBe('MFA of the kind "Phishing-resistant MFA"'); expect(says({}, { grantControls: ['block'] })).toContain('Nobody gets in');
    expect(ask([rule({ grantControls: ['termsOfUse'] })]).ways[0]!).toMatchObject({ result: PASS, detail: 'After accepted terms of use', by: ['P'] });
  });
  it('does not promise anything that depends on place, risk or unread groups', () => {
    for (const x of [{ limits: ['some places'] }, { signInRiskLevels: ['high'] }, { limits: undefined, narrowed: true }]) expect(results([rule(x)])[0], JSON.stringify(x)).toBe(PASS);
    expect(fit({ limits: ['some places'] })).toMatchObject({ fit: 'Applies sometimes', why: 'Asks for MFA, only for some places' });
    expect(results([rule({ includeUsers: [], includeGroups: ['g'] })])).toEqual([DARK, DARK, MORE, DARK, DARK]); expect(ask([rule(), rule({ displayName: 'X', includeUsers: [], includeGroups: ['g'] })]).ways[0]!.detail).toBe('MFA. It could not be read whether "X" applies too');
  });
  it('says how each policy fits, the exceptions first', () => {
    expect(ask([rule({ displayName: 'A', includeUsers: ['b'] }), rule({ displayName: 'B', state: 'disabled' }), rule({ displayName: 'C', state: 'enabledForReportingButNotEnforced' }), rule({ displayName: 'D' }), rule({ displayName: 'E', excludeRoles: [GA] })]).policies.map((p) => [p.name, p.fit])).toEqual([['E', 'Exception'], ['D', 'Applies'], ['C', 'Only reports'], ['A', 'Not for this account']]);
    expect(fit({ excludeUsers: ['a'] }).why).toBe('Left out by name. The policy asks for MFA'); expect(fit({ excludeUsers: ['a'], state: 'enabledForReportingButNotEnforced' }).why).toContain('only reports'); expect(fit({ includeApps: ['Office365'] }).why).toBe('Asks for MFA, only in some apps');
  });
  it('warns when the person cannot do what is asked', () => {
    const strength = rule({ grantControls: [], authenticationStrength: 'Phishing-resistant MFA' }); expect(ask([rule()], { methods: [] }).watch.join()).toContain('Has not registered MFA'); expect(ask([], { methods: [] }).watch).toEqual([]);
    expect(ask([strength], { methods: ['microsoftAuthenticatorPush'] }).watch.join()).toContain('found none'); expect(ask([strength]).watch).toEqual([]);
    const d = make([rule()]); d.mfaRegistration = { ...d.mfaRegistration, status: 'forbidden', data: null }; expect(signInTest(d, 'a')).toMatchObject({ watch: [], gaps: [expect.stringContaining('not known whether')] });
  });
  it('handles security defaults, closed accounts and missing data', () => {
    expect(results([], { defaults: true })).toEqual([MORE, MORE, MORE, NO, MORE]); expect(ask([], { user: { accountEnabled: false } }).closed).toContain('turned off'); expect(ask([], { user: { userType: 'Guest', externalUserState: 'PendingAcceptance' } })).toMatchObject({ guest: true, closed: expect.stringContaining('not accepted') });
    const d = make([]); expect(signInTest(d, 'nobody')).toBeNull(); d.caPolicies = { ...d.caPolicies, status: 'forbidden', data: null }; expect(signInTest(d, 'a')).toBeNull();
  });
  it('agrees with Not protected in every demo tenant', () => {
    for (const p of PROFILES) { const d = generateDatasets(p, now); for (const r of signInProtection(d)!.rows) { const w = signInTest(d, r.id)!.ways[0]!.result; expect([MORE, NO].includes(w), `${p.name} ${r.name}`).toBe(r.protection === 'Protected'); } }
  });
});
