import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, DEFAULT_SETTINGS, groupGoes } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), base = generateDatasets(PROFILES[1]!, now), ok = (data: unknown) => ({ status: 'ok', data }), no = { status: 'forbidden', data: null }, ID = '00000000-0000-4000-a000-000000000001', old = '2025-01-01T00:00:00Z';
const user = (id: string, x = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@northfield.example`, userType: 'Member', accountEnabled: true, createdDateTime: old, onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const team = (x = {}) => ({ id: ID, displayName: 'Sales', visibility: 'Private', ownerCount: 1, memberCount: 2, guestIds: [], memberIds: ['ann', 'bo'], ownerIds: ['ann'], sensitivityLabel: null, isTeam: true, created: old, ...x });
const policy = (x = {}) => ({ ...base.caPolicies.data![0]!, id: 'p', displayName: 'Require MFA', state: 'enabled', grantControls: ['mfa'], includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: [], ...x });
const act = (x = {}) => ok([{ id: ID, group: old, team: old, files: 0, storageBytes: 0, ...x }]);
const data = (x: Record<string, unknown> = {}) => ({ ...base, users: ok([user('ann'), user('bo'), user('off', { accountEnabled: false }), user('g1', { userType: 'Guest' }), user('g2', { userType: 'Guest' })]), groups: ok([team()]), caPolicies: ok([policy()]), roleAssignments: ok([]), groupActivity: act(), siteSharing: ok([]), ...x }) as unknown as Datasets;
const of = (x: Record<string, unknown> = {}) => groupGoes(data(x), `group:${ID}`, now, DEFAULT_SETTINGS)!, verdict = (x = {}) => of(x).verdict;

describe('before you delete a team or group', () => {
  it('stops when a policy or a role depends on it', () => {
    const out = of({ caPolicies: ok([policy({ excludeGroups: [ID] }), policy({ displayName: 'Block', grantControls: ['block'], excludeGroups: [ID] }), policy({ displayName: 'Only', includeUsers: [], includeGroups: [ID] })]) }); expect(out).toMatchObject({ verdict: 'Stop first', script: null, summary: expect.stringContaining('3 sign-in policies depend') });
    expect(out.steps[0]!.items.map((i) => i.detail)).toEqual([expect.stringContaining('has to follow'), expect.stringContaining('is blocked afterwards'), expect.stringContaining('stops covering')]);
    expect(verdict({ caPolicies: ok([policy({ state: 'disabled', excludeGroups: [ID] }), policy({ includeGroups: [ID] })]) })).toBe('Looks safe'); const role = of({ roleAssignments: ok([{ id: 'r', principalId: ID, principalName: '', principalType: 'group', roleId: 'x', roleName: 'User Administrator', scope: '/' }]) }); expect(role.verdict).toBe('Stop first'); expect(role.steps[0]).toMatchObject({ title: 'Give the admin roles another way', urgent: true });
    expect(of({ groups: ok([team({ displayName: 'All Company' })]) })).toMatchObject({ verdict: 'Stop first', steps: [], script: null });
  });
  it('never calls it safe when something is not known', () => {
    for (const x of [{ caPolicies: no }, { roleAssignments: { status: 'partial', data: [] } }, { groupActivity: no }, { groupActivity: ok([]) }, { groupActivity: act({ team: undefined }) }, { groupActivity: act({ group: null, team: null }), groups: ok([team({ created: undefined })]) }]) { const r = of(x); expect(r.verdict, JSON.stringify(x)).toBe('Not known'); }
    expect(of({ caPolicies: no }).script).toBeNull(); expect(of({ groupActivity: no }).facts.find((f) => f.label === 'Files')!.value).toBeNull();
  });
  it('knows a team in use, a new one, and one with files', () => {
    expect(of({ groupActivity: act({ team: '2026-12-20T00:00:00Z' }) })).toMatchObject({ verdict: 'Still in use', script: null }); expect(verdict({ groups: ok([team({ created: '2026-12-20T00:00:00Z' })]), groupActivity: act({ group: null, team: null }) })).toBe('Ask first');
    const f = of({ groupActivity: act({ files: 12 }), siteSharing: ok([{ siteId: 's', siteName: '', siteUrl: '', groupId: ID, anonymousItems: 1, organisationItems: 2, itemsScanned: 12 }]) }); expect(f.verdict).toBe('Ask first'); expect(f.steps.find((s) => s.title === 'Save what is needed')!.why).toMatch(/12 files.*3 shared links/); expect(f.script).toContain(ID);
    expect(of({ groups: ok([team({ isTeam: false })]) })).toMatchObject({ type: 'group', script: null });
  });
  it('finds who to ask, also when nobody is left', () => {
    const ask = (x: object) => of({ groups: ok([team(x)]) }).steps[0]!; expect(ask({})).toMatchObject({ title: 'Ask the owners', items: [{ name: 'Name ann' }] }); expect(ask({ ownerIds: ['off'], memberIds: ['bo', 'off'] })).toMatchObject({ title: 'Find someone to ask', items: [{ name: 'Name bo' }] }); expect(ask({ ownerIds: [], memberIds: ['off'] }).why).toContain('Nobody in it is active');
  });
  it('finds guests who have nothing else, but only when everything is known', () => {
    const groups = [team({ guestIds: ['g1', 'g2'] }), team({ id: 'other', guestIds: ['g2'], memberIds: ['g2'] })], lonely = (x = {}) => of({ groups: ok(groups), ...x }).steps.at(-1)!; expect(lonely()).toMatchObject({ title: 'Look at 1 guest with nothing left', items: [{ name: 'Name g1' }] }); expect(lonely({ groups: { status: 'partial', data: groups } }).title).toBe('Delete it');
  });
  it('writes to the members, and knows only what is in the assessment', () => {
    const en = of().message, sv = groupGoes(data(), ID, now, DEFAULT_SETTINGS, 'sv')!.message; expect(en).toContain('The team Sales closes on [date].'); expect(sv).toContain('Teamet Sales stängs den [datum].'); expect(en + sv + JSON.stringify(of())).not.toMatch(/[—!]/); expect(groupGoes(data(), 'group:none', now, DEFAULT_SETTINGS)).toBeNull(); expect(groupGoes(data({ groups: no }), ID, now, DEFAULT_SETTINGS)).toBeNull();
  });
});
