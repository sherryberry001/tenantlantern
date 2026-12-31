import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { buildReport, type Datasets, questionBlocks, runAssessment, securityQuestions, withKinds } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), demo = (i = 1) => structuredClone(generateDatasets(PROFILES[i]!, now)), of = (d: Datasets, lang: 'en' | 'sv' = 'en') => securityQuestions(d, runAssessment(d, now), now, 90, lang), one = (d: Datasets, key: string, lang?: 'sv') => of(d, lang).answers.find((a) => a.key === key)!;
const cut = (d: Datasets, k: keyof Datasets, status: string, keep = false) => ({ ...d, [k]: { ...d[k], status, data: keep ? d[k].data : null } }) as Datasets;

describe('security questions', () => {
  it('says yes only when nobody is left out', () => {
    const d = demo(), p = d.caPolicies.data!, spare = p[0]!.excludeUsers[0]!; expect(one(d, 'mfa')).toMatchObject({ state: 'Partly', text: expect.stringMatching(/for (\d+) of (\d+) accounts/) }); expect(one(d, 'legacy').state).toBe('Partly');
    // Someone has said that the exception is an emergency account.
    const told = withKinds(d, { [spare]: 'emergency' }); expect(one(told, 'mfa')).toMatchObject({ state: 'Yes', text: expect.stringContaining('Left out on purpose: 1 emergency account') }); expect(one(told, 'legacy').state).toBe('Yes'); expect(one(told, 'mfa-admins').state).toBe('Yes');
    expect(one(demo(2), 'mfa')).toMatchObject({ state: 'No', open: expect.arrayContaining(['CA-001']) });
  });
  it('never says yes when data is missing', () => {
    for (const i of [0, 1, 2]) for (const k of Object.keys(demo(i)) as (keyof Datasets)[]) for (const [status, keep] of [['forbidden', false], ['partial', true]] as const) {
      const full = withKinds(demo(i), { [demo(i).caPolicies.data![0]!.excludeUsers[0]!]: 'emergency' }), before = of(full).answers, after = of(cut(full, k, status, keep)).answers; expect(after).toHaveLength(before.length);
      after.forEach((a, n) => { if (a.state === 'Yes') expect(before[n]!.state, `${k} ${status} ${a.key}`).toBe('Yes'); });
    }
    const d = withKinds(demo(), { [demo().caPolicies.data![0]!.excludeUsers[0]!]: 'emergency' }); for (const [k, key] of [['users', 'mfa'], ['users', 'unused'], ['caPolicies', 'legacy'], ['roleAssignments', 'mfa-admins'], ['roleAssignments', 'least'], ['mailDomains', 'mail'], ['sharepointSettings', 'sharing'], ['authorizationPolicy', 'consent'], ['mfaRegistration', 'phishing'], ['skus', 'separate']] as const) for (const [status, keep] of [['error', false], ['partial', true]] as const) expect(one(cut(d, k, status, keep), key).state, `${k} ${status}`).toBe('Not known');
  });
  it('does not say yes when people can approve some apps', () => {
    const say = (...p: string[]) => { const d = demo(); d.authorizationPolicy.data!.permissionGrantPolicies = p; return one(d, 'consent').state; }, own = 'ManagePermissionGrantsForSelf.microsoft-user-default-'; expect(say()).toBe('Yes'); expect(say(`${own}low`)).toBe('Partly'); expect(say(`${own}recommended`)).toBe('Partly'); expect(say(`${own}legacy`)).toBe('No');
  });
  it('does not know about unused accounts without sign-ins', () => { const d = demo(); d.users.data![5]!.lastSignIn = undefined; expect(one(d, 'unused').state).toBe('Not known'); });
  it('says no when most accounts are not used', () => { const d = demo(); for (const u of d.users.data!) Object.assign(u, { createdDateTime: '2020-01-01T00:00:00Z', lastSignIn: null }); expect(one(d, 'unused').state).toBe('No'); });
  it('counts security defaults as blocking old methods, but not a limited rule', () => {
    const d = demo(); d.securityDefaults.data = { isEnabled: true }; expect(one(d, 'legacy').state).toBe('Yes'); const x = demo(); x.caPolicies.data!.find((p) => p.displayName.startsWith('Block legacy'))!.limits = ['some places']; expect(one(x, 'legacy').state).toBe('No');
  });
  it('keeps apart what nobody can see, in both languages', () => {
    const en = of(demo()), sv = of(demo(), 'sv'); expect(en.count['You answer']).toBe(9); expect(sv.answers.map((a) => a.state)).toEqual(en.answers.map((a) => a.state)); expect(sv.text).toContain('Krävs MFA för alla'); expect(sv.text).toContain('Svara själv.'); expect(en.text + sv.text).not.toMatch(/[—!]|undefined|NaN/);
    const b = questionBlocks(sv, 'sv'); expect(b.summary[0]).toContain('9 you have to answer yourself'); expect(b.blocks.filter((x) => x.type === 'table')).toHaveLength(3);
  });
  it('is a report, and says so when the data is gone', () => {
    const d = demo(), a = runAssessment(d, now), base = { tenant: 'T', demo: true, assessedAt: now.toISOString(), generatedAt: now.toISOString(), currency: 'USD', results: a, chains: [], datasetStatus: {}, licences: null, remediation: [], history: [] };
    expect(JSON.stringify(buildReport('questions', { ...base, questions: questionBlocks(of(d), 'en') }))).toContain('never yes'); expect(JSON.stringify(buildReport('questions', base).blocks)).toContain('no longer stored');
  });
});
