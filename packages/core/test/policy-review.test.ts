import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessChanges, type CaPolicy, type Datasets, policyReview, policyText } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const account = (id: string, x: object = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(900), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1), ...x });
const rule = (x: Partial<CaPolicy> = {}): CaPolicy => ({ id: 'p', displayName: 'MFA', state: 'enabled', includeUsers: ['All'], excludeUsers: ['a'], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, limits: [], excludeRoles: [], guests: { include: null, exclude: null }, session: [], changed: ago(100), ...x });
function make(caPolicies: CaPolicy[], x: Record<string, object[]> = {}): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({ users: [account('a'), account('b'), account('c'), account('off', { accountEnabled: false })], caPolicies, roleAssignments: [{ id: 'r', principalId: 'b', principalName: '', principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope: '/' }], groups: [], policyGroups: [], ...x })) d[k] = { ...d[k], status: 'ok', data };
  return d as unknown as Datasets;
}
const ask = (d: Datasets) => policyReview(d, now)!, row = (p: Partial<CaPolicy>, x?: Record<string, object[]>) => ask(make([rule(p)], x)).rows[0]!, texts = (p: Partial<CaPolicy>, x?: Record<string, object[]>) => row(p, x).issues.map((i) => i.text).join(' | ');

describe('policies in words', () => {
  it('says what a policy does, for whom and where', () => {
    expect(row({})).toMatchObject({ does: 'Asks for MFA for everyone, except Name a, in every app.', state: 'On', reaches: 2, out: ['Name a'], issues: [] });
    expect(row({ includeUsers: [], includeRoles: [GA], excludeUsers: [], grantControls: ['mfa', 'compliantDevice'], includeApps: ['Office365', 'MicrosoftAdminPortals'], limits: ['some places'] })).toMatchObject({ does: 'Asks for MFA or a compliant device for people with the role Global Administrator, in Office 365 and the admin portals. Only for some places.', reaches: 1 });
    expect(row({ grantControls: ['block'], clientAppTypes: ['other'], signInRiskLevels: ['high', 'medium'] }).does).toBe('Blocks sign-in for everyone, except Name a, in every app. Only from old programs that cannot do MFA and when the sign-in risk is high or medium.');
    expect(row({ grantControls: [], grantOperator: null, session: ['sign in again every 4 hours'] }).does).toContain('Limits the session for everyone'); expect(row({ grantControls: ['mfa'], authenticationStrength: 'Phishing-resistant MFA', grantOperator: 'AND' }).does).toContain('Asks for MFA of the kind "Phishing-resistant MFA" for');
  });
  it('counts what has no known name, and never shows an ID', () => {
    const r = row({ includeUsers: [], includeGroups: ['g-1', 'g-2'], excludeApps: ['app-1'] }, { policyGroups: [{ id: 'g-1', displayName: 'Sales', memberIds: ['b'] }] }); expect(r.does).toContain('the groups Sales and 1 group without a known name'); expect(r.does).toContain('but not in 1 app without a known name'); expect(r.does).not.toMatch(/g-2|app-1/); expect(r).toMatchObject({ reaches: 1, unsure: 1 });
  });
  it('finds policies that do nothing', () => {
    expect(texts({ includeUsers: [], includeGroups: ['g'] }, { policyGroups: [{ id: 'g', displayName: 'Empty', memberIds: [] }] })).toContain('reaches nobody'); expect(texts({ includeUsers: [], includeGroups: ['g'] })).not.toContain('reaches nobody');
    expect(texts({ grantControls: [], grantOperator: null })).toContain('asks for nothing'); expect(texts({ grantControls: [], grantOperator: null, session: undefined })).not.toContain('asks for nothing');
    const test = { state: 'enabledForReportingButNotEnforced' as const }; expect(row(test).issues).toMatchObject([{ level: 'medium', text: expect.stringContaining('has not changed for 100 days') }]); expect(row({ ...test, changed: ago(3) }).issues).toMatchObject([{ level: 'low' }]); expect(row({ ...test, changed: undefined }).issues).toMatchObject([{ level: 'medium' }]); expect(texts({ state: 'disabled' })).toContain('protects nobody');
  });
  it('warns when nobody is an exception, and about things that are gone', () => {
    expect(texts({ excludeUsers: [] })).toContain('Nobody is an exception'); expect(texts({ excludeUsers: [], includeApps: ['Office365'] })).toBe(''); expect(texts({ excludeUsers: [], excludeGroups: ['x'] })).toBe('');
    expect(texts({ excludeUsers: ['a', 'left'], excludeGroups: ['g'] }, { policyGroups: [{ id: 'g', displayName: 'Deleted group', memberIds: [] }] })).toContain('1 account and 1 group that no longer exist');
    const d = make([rule({ excludeUsers: ['a', 'left'] })]); d.users = { ...d.users, status: 'partial' }; expect(ask(d).rows[0]!.issues).toEqual([]);
  });
  it('points out a repeated policy once, but not a second layer', () => {
    const all = rule(), found = (...p: CaPolicy[]) => ask(make(p)).rows.map((r) => r.issues.length);
    expect(found(all, rule({ id: 'q', includeApps: ['Office365'] }))).toEqual([0, 1]); expect(found(all, rule({ id: 'q' }))).toEqual([0, 1]);
    for (const x of [{ includeUsers: [], includeRoles: [GA] }, { signInRiskLevels: ['high'] }, { grantControls: ['block'], transferMethods: ['deviceCodeFlow'] }, { session: ['sign in again every time'] }, { excludeUsers: ['b'] }]) expect(found(all, rule({ id: 'q', ...x })), JSON.stringify(x)).toEqual([0, 0]);
    expect(found(rule({ state: 'disabled' }), rule({ id: 'q', includeApps: ['Office365'] }))[1]).toBe(0); expect(found(rule({ limits: undefined }), rule({ id: 'q', includeApps: ['Office365'] }))).toEqual([0, 0]);
  });
  it('writes a document, and says what is missing', () => {
    const d = make([rule(), rule({ id: 'q', displayName: 'Two', state: 'disabled', session: undefined })]); d.roleAssignments = { ...d.roleAssignments, status: 'partial' }; const t = policyText('X', '2026-12-30', ask(d));
    expect(t).toContain('On: 1. Report-only: 0. Off: 1.'); expect(t).toContain('Reaches 2 accounts.'); expect(t).toContain('Would leave out: Name a.'); expect(t).toMatch(/Good to know:\n- Not all admin roles.*\n- This assessment is from before/); expect(t).not.toMatch(/[—!]/);
    d.users = { ...d.users, status: 'forbidden', data: null }; expect(ask(d).rows[0]).toMatchObject({ reaches: null, issues: [] }); d.caPolicies = { ...d.caPolicies, status: 'forbidden', data: null }; expect(policyReview(d, now)).toBeNull();
  });
  it('does not call new fields a change in the policy', () => {
    const old = rule(); delete old.session; delete old.changed; expect(accessChanges(make([old]), make([rule({ changed: ago(1) })])).changes).toEqual([]);
    expect(accessChanges(make([rule()]), make([rule({ session: ['sign in again every time'] })])).changes.map((c) => c.what)).toEqual(['Policy settings changed']);
  });
});
