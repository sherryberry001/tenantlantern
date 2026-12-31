import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type AccountKind, type Datasets, DEFAULT_SETTINGS, readyJobs, withKinds } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const demo = (i: number) => structuredClone(generateDatasets(PROFILES[i]!, now));
const jobs = (d: Datasets) => readyJobs(d, now, DEFAULT_SETTINGS), keys = (d: Datasets) => jobs(d).map((j) => j.key);
/** A tenant where only accounts matter: nobody is covered by a policy. */
function people(ids: string[], kinds?: Record<string, AccountKind>): Datasets {
  const d = demo(0) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({
    users: ids.map((id) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(900), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1) })),
    mfaRegistration: ids.map((id) => ({ id, userPrincipalName: '', isAdmin: false, isMfaRegistered: false, isMfaCapable: false, isPasswordlessCapable: false, methods: [] })),
    groups: [], caPolicies: [], roleAssignments: [], securityDefaults: { isEnabled: false },
  })) d[k] = { ...d[k], status: 'ok', data };
  return withKinds(d as unknown as Datasets, kinds);
}

describe('ready to do', () => {
  it('lists every job once, the most urgent first, in plain words', () => {
    const order = ['emergency', 'roles', 'secrets', 'same', 'register', 'protection', 'around', 'pretend', 'allowed', 'admins', 'mail', 'open', 'apps', 'policies', 'unused', 'tidy', 'alike', 'licences', 'expired', 'key', 'owners', 'phone'];
    for (let i = 0; i < PROFILES.length; i++) {
      const all = jobs(demo(i)), k = all.map((j) => j.key); expect(k.length).toBeGreaterThan(3); expect(k).toEqual(order.filter((x) => k.includes(x)));
      for (const j of all) { expect(j.title + j.why).not.toMatch(/[—!]|undefined|null|NaN/); expect(j.title).not.toMatch(/\b0 /); expect(j.why).toMatch(/[^.]\.$/); expect(j.path).toMatch(/^\/(identity|graph|email|sharepoint|licences|threats)/); }
    }
  });
  it('counts people, and knows one from many', () => {
    const title = (ids: string[], key: string) => jobs(people(ids)).find((j) => j.key === key)?.title;
    expect(title(['a'], 'register')).toBe('Ask 1 person to register MFA'); expect(title(['a', 'b'], 'register')).toBe('Ask 2 people to register MFA');
    expect(title(['a'], 'protection')).toBe('Close the sign-in gaps for 1 account'); expect(title(['a', 'b'], 'protection')).toBe('Close the sign-in gaps for 2 accounts');
  });
  it('does not ask to protect an emergency account', () => {
    expect(jobs(people(['a', 'safe'], { safe: 'emergency' })).find((j) => j.key === 'protection')!.title).toContain('1 account'); expect(keys(people(['safe'], { safe: 'emergency' }))).not.toContain('protection');
  });
  it('gives no job from data that is missing', () => {
    const d = demo(2) as unknown as Record<string, object>; for (const k of Object.keys(d)) d[k] = { ...d[k], status: 'forbidden', data: null };
    expect(jobs(d as unknown as Datasets)).toEqual([]);
    const m = demo(2); m.mfaRegistration = { ...m.mfaRegistration, status: 'unlicensed', data: null }; for (const k of ['register', 'allowed', 'admins', 'phone']) expect(keys(m)).not.toContain(k);
  });
});
