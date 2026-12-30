import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type AccountKind, copilotPeople, type Datasets, DEFAULT_SETTINGS, emergencyAccess, isAccountKind, ownership, runAssessment, signInProtection, unusedAccess, whatIf, withKinds } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString(), guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const account = (i: number, x: object = {}) => ({ id: guid(i), displayName: `P${i}`, userPrincipalName: `p${i}@x.onmicrosoft.com`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(i), ...x });
const group = (i: number, owners: number[], members: number[]) => ({ id: guid(i), displayName: `G${i}`, visibility: 'Private', ownerCount: owners.length, memberCount: members.length, guestIds: [], ownerIds: owners.map(guid), memberIds: members.map(guid), sensitivityLabel: null, isTeam: true });
const role = (i: number) => ({ id: `r${i}`, principalId: guid(i), principalName: '', principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope: '/' });
const mfa = (i: number, methods = ['fido2SecurityKey']) => ({ id: guid(i), userPrincipalName: '', isAdmin: false, isMfaRegistered: methods.length > 0, isMfaCapable: true, isPasswordlessCapable: true, methods });
const rule = (x: object = {}) => ({ id: 'p', displayName: 'MFA', state: 'enabled', includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, ...x });
const IDLE = { lastSignIn: ago(200) };
function make(x: { users: object[]; groups?: object[]; roles?: object[]; mfa?: object[]; policies?: object[] }, kinds: Record<number, AccountKind> = {}): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({ users: x.users, groups: x.groups ?? [], roleAssignments: x.roles ?? [], mfaRegistration: x.mfa ?? [], caPolicies: x.policies ?? [], policyGroups: [], securityDefaults: { isEnabled: false } })) d[k] = { ...d[k], status: 'ok', data };
  return withKinds(d as unknown as Datasets, Object.fromEntries(Object.entries(kinds).map(([i, k]) => [guid(Number(i)), k])));
}
const first = (d: Datasets) => Object.fromEntries(unusedAccess(d, now, 90)!.accounts.map((a) => [a.name, a.first.join()]));
const effects = (d: Datasets, id: 'mfa-everyone' | 'unused-accounts') => Object.fromEntries(whatIf(d, id, now, DEFAULT_SETTINGS).rows.map((r) => [r.name, r.effect]));

describe('account kinds', () => {
  it('marks a copy, ignores what it does not know, and never changes a control', () => {
    const d = generateDatasets(PROFILES[0]!, now), copy = structuredClone(d), all = Object.fromEntries(d.users.data!.map((u, i) => [u.id, (['emergency', 'service', 'shared', 'test'] as const)[i % 4]!])), m = withKinds(d, all);
    expect(m.users.data![0]!.kind).toBe('emergency'); expect(d).toEqual(copy); expect(runAssessment(m, now)).toEqual(runAssessment(d, now));
    expect(withKinds(d, undefined)).toBe(d); expect(withKinds(d, { nobody: 'test' })).toBe(d); expect(withKinds(d, { [d.users.data![0]!.id]: 'constructor' as never })).toBe(d); expect(isAccountKind('toString')).toBe(false);
    const none = { ...d, users: { ...d.users, status: 'forbidden' as const, data: null } }; expect(withKinds(none, all)).toBe(none);
  });
  it('does not count or suggest a marked account as owner', () => {
    const x = { users: [account(1), account(2), account(3)], groups: [group(20, [1, 2], [1, 2, 3])] }; expect(ownership(make(x), now, 90)!.rows).toEqual([]);
    const r = ownership(make(x, { 2: 'test' }), now, 90)!.rows[0]!; expect(r).toMatchObject({ state: 'One person', owners: 'P1. P2 is a test account' }); expect(r.suggested.map((s) => s.name)).toEqual(['P3']);
    expect(ownership(make(x, { 2: 'test', 3: 'service' }), now, 90)!.rows[0]!.suggested).toEqual([]);
  });
  it('knows why a marked account is unused, and keeps it out of the script', () => {
    const off = { ...IDLE, accountEnabled: false }, x = { users: [account(1, IDLE), account(2, off), account(3, off), account(4, off), account(5, IDLE), account(6, off), account(7)], roles: [role(1), role(5)], groups: [group(20, [7], [2, 3, 4, 6, 7])] };
    expect(unusedAccess(make(x), now, 90)!.start!.accounts).toBe(4);
    const d = make(x, { 1: 'emergency', 2: 'shared', 3: 'service', 5: 'test', 6: 'emergency' }), f = first(d);
    expect(f).not.toHaveProperty('P1'); expect(f.P2).toContain('shared mailbox'); expect(f.P3).toContain('Used by a system'); expect(f.P4).toBe(''); expect(f.P5).toBe('It is a test account. Remove the admin role first'); expect(f.P6).toContain('turned off. Turn it on');
    const s = unusedAccess(d, now, 90)!.start!; expect(s.accounts).toBe(1); expect(s.script).not.toContain(guid(2)); expect(s.script).not.toContain(guid(6));
  });
  it('lists only the marked emergency accounts, and says when one cannot help', () => {
    const x = { users: [account(1, IDLE), account(2, IDLE), account(3, { accountEnabled: false })], roles: [role(1), role(2)], mfa: [mfa(1), mfa(2), mfa(3)], policies: [] };
    expect(emergencyAccess(make(x), now)).toMatchObject({ marked: false, others: 0 }); expect(emergencyAccess(make(x, { 2: 'service' }), now)!.accounts.map((a) => a.name)).toEqual(['P1']);
    const e = emergencyAccess(make(x, { 1: 'emergency', 3: 'emergency' }), now)!; expect(e).toMatchObject({ marked: true, others: 1, ready: 1 });
    const bad = e.accounts.find((a) => a.name === 'P3')!; expect(bad).toMatchObject({ state: 'Not ready', why: 'Marked as an emergency account' }); expect(bad.must.join()).toMatch(/Turn the account on.*no such active role/); expect(e.query).toContain(guid(3)); expect(e.query).not.toContain(guid(2));
    const p = { ...make(x, { 3: 'emergency' }) }; p.roleAssignments = { ...p.roleAssignments, status: 'partial' }; expect(emergencyAccess(p, now)!.accounts[0]!.must.join()).toContain('Not all roles could be read');
  });
  it('plans MFA with the marks', () => {
    const x = { users: [account(1), account(2), account(3), account(4, IDLE)], roles: [role(1), role(4)], mfa: [mfa(1), mfa(2), mfa(3, [])] }, d = make(x, { 1: 'emergency', 2: 'service', 3: 'shared' });
    expect(effects(make(x), 'mfa-everyone')).toEqual({ P1: 'Keeps working', P2: 'Keeps working', P3: 'Has to register', P4: 'Emergency account?' });
    expect(effects(d, 'mfa-everyone')).toEqual({ P1: 'Left out', P2: 'Check first', P3: 'Check first', P4: 'Emergency account?' });
    const w = whatIf(d, 'mfa-everyone', now, DEFAULT_SETTINGS); expect(w.summary).toContain('Need a check first: 3. Left out: 1.'); expect(w.first.join()).toMatch(/Decide about the 1 account that is red.*Exclude the 1 emergency account from/); 
    expect(whatIf(make({ ...x, users: x.users.slice(0, 3) }, { 1: 'emergency' }), 'mfa-everyone', now, DEFAULT_SETTINGS).first.join()).not.toMatch(/Decide about|Choose at least/);
  });
  it('leaves marked accounts on when unused accounts are turned off', () => {
    const x = { users: [account(1, IDLE), account(2, IDLE), account(3, IDLE), account(4, IDLE)], roles: [role(1), role(2)] };
    expect(effects(make(x, { 1: 'emergency', 2: 'test', 3: 'service' }), 'unused-accounts')).toEqual({ P1: 'Left on', P2: 'Admin role first', P3: 'Check first', P4: 'Loses access' });
  });
  it('explains an emergency account without MFA, and leaves it out of the reasons to close', () => {
    const x = { users: [account(1), account(2)], policies: [rule({ excludeUsers: [guid(1)] })] }; expect(signInProtection(make(x))!.exceptions).toBe(true);
    const s = signInProtection(make(x, { 1: 'emergency' }))!; expect(s.exceptions).toBe(false); expect(s.rows[0]).toMatchObject({ protection: 'Not protected', why: 'Emergency account. Leave it as an exception, with a passkey' });
  });
  it('does not plan Copilot for an account that is not a person', () => {
    const d = generateDatasets(PROFILES[0]!, now), c = copilotPeople(d, now, DEFAULT_SETTINGS)!, id = c.people[0]!.id.slice(5), m = copilotPeople(withKinds(d, { [id]: 'test' }), now, DEFAULT_SETTINGS)!;
    expect(c.marked).toBe(0); expect(m).toMatchObject({ marked: 1, skipped: c.skipped }); expect(m.people).toHaveLength(c.people.length - 1);
  });
});
