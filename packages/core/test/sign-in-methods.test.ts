import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type AccountKind, type Datasets, DEFAULT_SETTINGS, signInMethods, takeover, whatIf, withKinds } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const account = (id: string, x: object = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(900), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1), ...x });
/** Accounts by name, with the methods each has registered. null leaves it out of the report. */
function make(have: Record<string, string[] | null>, x: { users?: Record<string, object>; admins?: string[]; blocked?: string[]; kinds?: Record<string, AccountKind> } = {}): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>, real = (m: string[]) => m.some((k) => k !== 'email');
  for (const [k, data] of Object.entries({
    users: Object.keys(have).map((id) => account(id, x.users?.[id])), groups: [], caPolicies: [], securityDefaults: { isEnabled: false },
    mfaRegistration: Object.entries(have).flatMap(([id, m]) => (m ? [{ id, userPrincipalName: '', isAdmin: false, isMfaRegistered: real(m), isMfaCapable: real(m) && !x.blocked?.includes(id), isPasswordlessCapable: false, methods: m }] : [])),
    roleAssignments: (x.admins ?? []).map((id) => ({ id: `r${id}`, principalId: id, principalName: '', principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope: '/' })),
  })) d[k] = { ...d[k], status: 'ok', data };
  return withKinds(d as unknown as Datasets, x.kinds);
}
const ask = (...p: Parameters<typeof make>) => signInMethods(make(...p), now, 90)!, OLD = { lastSignIn: ago(200) };

describe('MFA methods', () => {
  it('sorts people by what they have', () => {
    const m = ask({ none: [], reset: ['email'], phone: ['mobilePhone', 'email'], app: ['mobilePhone', 'softwareOneTimePasscode'], key: ['passKeySynced', 'mobilePhone'], hello: ['windowsHelloForBusiness'], off: ['mobilePhone'], gone: null }, { blocked: ['off'] });
    expect(Object.fromEntries(m.rows.map((r) => [r.id, r.level]))).toEqual({ none: 'No MFA', reset: 'No MFA', phone: 'Phone only', app: 'App or code', key: 'Phishing-resistant', hello: 'Phishing-resistant', off: 'Not allowed', gone: 'Not known' });
    expect(m.count).toEqual({ 'No MFA': 2, 'Not allowed': 1, 'Phone only': 1, 'Not known': 1, 'App or code': 1, 'Phishing-resistant': 2 }); expect(m.rows.find((r) => r.id === 'phone')!.methods).toEqual(['Phone number', 'Email, for password reset']);
  });
  it('asks each person for one thing, and never puts addresses where others see them', () => {
    const m = ask({ a: [], b: ['mobilePhone'], c: ['mobilePhone'], d: ['microsoftAuthenticatorPush'], e: ['fido2SecurityKey'], f: ['softwareOneTimePasscode'] }, { admins: ['c', 'd', 'e'], blocked: ['f'] });
    expect(m.asks.map((a) => [a.key, a.people.map((p) => p.id)])).toEqual([['register', ['a']], ['allowed', ['f']], ['admins', ['c', 'd']], ['phone', ['b']]]); expect(m.admins).toEqual({ all: 3, proof: 1 });
    for (const a of m.asks) { expect(a.message).toMatch(/^Bcc: /); expect(a.message.split('\n').slice(1).join()).not.toContain('x.example'); expect(a.message).not.toMatch(/[—!]/); } expect(m.asks[2]!.message).toContain('Bcc: c@x.example; d@x.example');
  });
  it('does not bother accounts that nobody uses, or that are not people', () => {
    const m = ask({ a: [], idle: [], box: [], safe: [], guest: [], shut: [] }, { users: { idle: OLD, guest: { userType: 'Guest' }, shut: { accountEnabled: false } }, admins: ['safe'], kinds: { box: 'shared', safe: 'emergency' } });
    expect(m.asks.map((a) => a.people.map((p) => p.id))).toEqual([['a']]); expect(m).toMatchObject({ idle: 1, marked: 2, admins: { all: 0, proof: 0 } }); expect(m.count['No MFA']).toBe(2); expect(m.rows.map((r) => r.id).sort()).toEqual(['a', 'box', 'idle', 'safe']);
    const next = (id: string) => m.rows.find((r) => r.id === id)!.next; expect(next('idle')).toContain('account is needed'); expect(next('box')).toContain('shared by several people'); expect(next('safe')).toContain('security key in a safe');
  });
  it('says what is missing', () => {
    const d = make({ a: ['mobilePhone'] }); d.roleAssignments = { ...d.roleAssignments, status: 'forbidden', data: null }; expect(signInMethods(d, now, 90)!.gaps.join()).toContain('admin roles'); d.mfaRegistration = { ...d.mfaRegistration, status: 'unlicensed', data: null }; expect(signInMethods(d, now, 90)).toBeNull();
  });
  it('sees a phone as the only method, also next to an email for password reset', () => {
    const d = make({ a: ['mobilePhone', 'email'] }); expect(whatIf(d, 'mfa-everyone', now, DEFAULT_SETTINGS).rows[0]!.detail).toBe('Uses a phone number for MFA'); expect(takeover(d, 'user:a', now, 90)!.weak.map((w) => w.text).join()).toContain('Has only a phone number');
  });
});
