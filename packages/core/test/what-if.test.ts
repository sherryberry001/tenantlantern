import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, DEFAULT_SETTINGS, planText, runAssessment, score, whatIf, WHAT_IF_ORDER, WHAT_IFS, type WhatIfId, whatIfPlan, whatIfWorth } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), GA = '62e90394-69f5-4237-9190-012177145e10', SYNC = 'd29b2b05-8046-44ba-8758-1e26182fcf32', OLD = '2026-05-01T00:00:00Z';
const account = (id: string, x: object = {}) => ({ id, displayName: id, userPrincipalName: `${id}@example.com`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: now.toISOString(), ...x });
const mfa = (id: string, on: boolean, methods = ['fido2']) => ({ id, userPrincipalName: id, isAdmin: false, isMfaRegistered: on, isMfaCapable: on, isPasswordlessCapable: false, methods: on ? methods : [] });
const role = (id: string, roleId: string) => ({ id: `r-${id}`, principalId: id, principalName: id, principalType: 'user', roleId, roleName: roleId === GA ? 'Global Administrator' : 'Role', scope: '/' });
const group = (id: string, ownerIds: string[], memberIds: string[], x: object = {}) => ({ id, displayName: id, visibility: 'Private', ownerCount: ownerIds.length, memberCount: memberIds.length, guestIds: [], ownerIds, memberIds, sensitivityLabel: null, isTeam: true, ...x });
const rule = (x: object) => ({ id: 'p', displayName: 'p', state: 'enabled', includeUsers: ['All'], excludeUsers: [], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, ...x });
function make(x: Partial<Record<'users' | 'groups' | 'roleAssignments' | 'mfaRegistration' | 'caPolicies', object[]>>, defaults = false): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)); for (const k of ['users', 'groups', 'roleAssignments', 'mfaRegistration', 'caPolicies'] as const) d[k] = { ...d[k], status: 'ok', data: x[k] ?? [] } as never;
  d.securityDefaults = { ...d.securityDefaults, status: 'ok', data: { isEnabled: defaults } }; return d;
}
const ask = (d: Datasets, id: WhatIfId) => whatIf(d, id, now, DEFAULT_SETTINGS), effects = (d: Datasets, id: WhatIfId) => Object.fromEntries(ask(d, id).rows.map((r) => [r.name, r.effect]));

describe('what if', () => {
  it('never touches the collected data, and starts from the same score as the assessment', () => {
    for (const p of PROFILES) { const d = generateDatasets(p, now), copy = structuredClone(d), s = score(runAssessment(d, now)).value; for (const id of Object.keys(WHAT_IFS) as WhatIfId[]) expect(ask(d, id).score.before).toBe(s); expect(d).toEqual(copy); }
  });
  it('says what each change is worth, and what they give together', () => {
    for (const p of PROFILES) { const d = generateDatasets(p, now), w = whatIfWorth(d, now, DEFAULT_SETTINGS), best = Math.max(0, ...Object.values(w.each).map((x) => x.points));
      for (const id of Object.keys(WHAT_IFS) as WhatIfId[]) { const one = ask(d, id), e = w.each[id]; if (one.nothing) expect(e).toBeUndefined(); else expect(e).toEqual({ points: one.score.after! - one.score.before!, risks: one.risks.before - one.risks.after }); }
      expect(w.together.score.after! - w.together.score.before!).toBeGreaterThanOrEqual(best); expect(w.together.changes).toBe(Object.keys(w.each).length); }
  });
  it('sorts everyone by what MFA means for them', () => {
    const users = [account('ok'), account('new'), account('mailbox', { lastSignIn: null }), account('sync'), account('glass', { lastSignIn: OLD }), account('odd'), account('off', { accountEnabled: false }), account('done')], d = make({ users, mfaRegistration: [mfa('ok', true), mfa('new', false), mfa('mailbox', false), mfa('sync', false), mfa('glass', false), mfa('done', true)], roleAssignments: [role('sync', SYNC), role('glass', GA), role('done', 'x')], caPolicies: [rule({ includeUsers: [], includeRoles: ['x'] })] });
    expect(effects(d, 'mfa-everyone')).toEqual({ ok: 'Keeps working', new: 'Has to register', mailbox: 'Check first', sync: 'Must be excluded', glass: 'Emergency account?', odd: 'Not known' });
    const w = ask(d, 'mfa-everyone'); expect(w.changes.find((c) => c.controlId === 'CA-001')).toMatchObject({ before: 'FAIL', after: 'PASS' }); expect(w.score.after!).toBeGreaterThan(w.score.before!); expect(w.left).toBeNull(); expect(w.blind[0]).toContain('does not read the sign-in log'); expect(w.rows[0]!.tone).toBe('critical');
    expect(Object.keys(effects(d, 'mfa-admins'))).toEqual(['glass']);
  });
  it('does not call someone covered when the exceptions are not known', () => {
    const d = make({ users: [account('a')], mfaRegistration: [mfa('a', true)], roleAssignments: [role('a', GA)], caPolicies: [rule({ includeUsers: ['a'], excludeGroups: ['unknown'] })] }); expect(effects(d, 'mfa-everyone')).toEqual({ a: 'Keeps working' });
    (d.caPolicies.data as { excludeGroups: string[] }[])[0]!.excludeGroups = []; expect(effects(d, 'mfa-everyone')).toEqual({});
  });
  it('says so when there is nothing to do, or nothing to work from', () => {
    const d = make({ users: [account('a')], roleAssignments: [role('a', GA)] }, true); expect(ask(d, 'mfa-everyone').nothing).toContain('nothing to change'); expect(ask(d, 'mfa-admins').nothing).toContain('Security defaults are on');
    for (const [k, id] of [['caPolicies', 'mfa-everyone'], ['users', 'unused-accounts'], ['groups', 'private-groups']] as const) { const x = make({}); x[k] = { ...x[k], status: 'forbidden', data: null } as never; const w = ask(x, id); expect(w.nothing).toContain('cannot be worked out'); expect(w.score.after).toBe(w.score.before); expect(w.rows).toEqual([]); }
  });
  it('finds the people an exception let through', () => {
    const d = make({ users: [account('a'), account('b'), account('c')], mfaRegistration: [mfa('a', false), mfa('b', true)], groups: [group('g', [], ['b'])], caPolicies: [rule({ excludeUsers: ['a'], excludeGroups: ['g', 'hidden'] })] }), w = ask(d, 'clean-exceptions');
    expect(effects(d, 'clean-exceptions')).toEqual({ a: 'Has to register', b: 'Keeps working' }); expect(w.blind[0]).toContain('1 excluded group'); expect(w.changes).toMatchObject([{ controlId: 'CA-006', after: 'PASS' }]);
  });
  it('points out teams and emergency accounts before unused accounts are turned off', () => {
    const many = Array.from({ length: 8 }, (_, i) => account(`x${i}`, { lastSignIn: OLD, assignedSkuIds: ['s'] })), d = make({ users: [account('here'), account('glass', { lastSignIn: OLD }), account('owner', { lastSignIn: OLD }), account('shared', { lastSignIn: OLD }), account('sync', { lastSignIn: OLD }), ...many], roleAssignments: [role('glass', GA), role('sync', SYNC)], groups: [group('Alone', ['owner', 'x0'], ['here']), group('Fine', ['shared', 'here'], [])] }), e = effects(d, 'unused-accounts'), w = ask(d, 'unused-accounts');
    expect(e).toMatchObject({ glass: 'Emergency account?', sync: 'Runs the sync', owner: 'Team loses its owner', x0: 'Team loses its owner', shared: 'Loses access' }); expect(e).not.toHaveProperty('here'); expect(w.summary).toContain('10 accounts would be turned off. They hold 8 licences'); expect(w.left).toContain('2 ');
  });
  it('takes guests out everywhere, and tells what a closed group means', () => {
    const g = { userType: 'Guest', externalUserState: 'Accepted', lastSignIn: OLD }, d = make({ users: [account('a'), account('b'), account('guest', g), account('boss', g)], groups: [group('Open', ['a'], ['a'], { visibility: 'Public' }), group('Orphan', [], ['a', 'b'], { visibility: 'Public' }), group('All', ['a'], ['a', 'b'], { visibility: 'Public' }), group('Mix', ['boss'], ['a', 'guest'], { guestIds: ['guest'] })] });
    expect(effects(d, 'old-guests')).toEqual({ guest: 'Loses access', boss: 'Team loses its owner' }); expect(ask(d, 'old-guests').changes.find((c) => c.controlId === 'ID-003')!.after).toBe('NOT_APPLICABLE');
    expect(effects(d, 'private-groups')).toEqual({ Orphan: 'Nobody can let people in', Open: 'Closes for others', All: 'No difference' }); expect(ask(d, 'private-groups').rows.find((r) => r.name === 'Open')!.detail).toContain('1 person outside');
  });
  it('takes several changes in order, and gives the same total as the list of changes', () => {
    for (const p of PROFILES) { const d = generateDatasets(p, now), copy = structuredClone(d), w = whatIfWorth(d, now, DEFAULT_SETTINGS), ids = Object.keys(w.each) as WhatIfId[], plan = whatIfPlan(d, ids, now, DEFAULT_SETTINGS);
      expect(d).toEqual(copy); expect(plan.score).toEqual(w.together.score); expect(plan.risks).toEqual(w.together.risks); expect(plan.steps.map((s) => s.id)).toEqual(WHAT_IF_ORDER.filter((x) => ids.includes(x))); plan.steps.forEach((s, i) => { if (i) expect(s.score.before).toBe(plan.steps[i - 1]!.score.after); });
      for (const id of ids) { const one = whatIfPlan(d, [id], now, DEFAULT_SETTINGS), alone = ask(d, id); expect(one.score).toEqual(alone.score); expect(one.changes).toEqual(alone.changes); expect(one.rows.length).toBe(alone.rows.length); } }
  });
  it('does not ask an account for MFA that an earlier step turned off', () => {
    const many = Array.from({ length: 6 }, (_, i) => account(`x${i}`, { lastSignIn: OLD })), d = make({ users: [account('new'), account('glass', { lastSignIn: OLD }), ...many], mfaRegistration: [mfa('new', false), mfa('glass', false), ...many.map((u) => mfa(u.id, false))], roleAssignments: [role('glass', GA)] });
    const p = whatIfPlan(d, ['mfa-everyone', 'unused-accounts'], now, DEFAULT_SETTINGS), row = (id: string) => p.rows.find((r) => r.id === id)!; expect(p.steps.map((s) => s.id)).toEqual(['unused-accounts', 'mfa-everyone']); expect(row('x0').effects.map((e) => e.step)).toEqual([1]); expect(row('new').effects.map((e) => e.effect)).toEqual(['Has to register']); expect(row('glass').effects.map((e) => e.step)).toEqual([1, 2]); expect(p.rows[0]!.name).toBe('glass');
    const text = planText(p, 'Contoso', now); expect(text).toContain('1. Turn off accounts nobody uses'); expect(text).toContain('Nothing has been changed.'); expect(text).toContain('- glass (glass@example.com): step 1, Emergency account. Not signed in'); expect(text).not.toContain('undefined');
  });
  it('says why a step does nothing', () => {
    const d = make({ users: [account('a')], roleAssignments: [role('a', GA)] }, true); expect(whatIfPlan(d, ['mfa-everyone'], now, DEFAULT_SETTINGS).steps[0]!.skipped).toContain('nothing to change'); expect(whatIfPlan(d, [], now, DEFAULT_SETTINGS)).toMatchObject({ steps: [], rows: [], changes: [] });
    const x = make({}); x.caPolicies = { ...x.caPolicies, status: 'forbidden', data: null } as never; expect(whatIfPlan(x, ['mfa-everyone'], now, DEFAULT_SETTINGS).steps[0]!.skipped).toContain('cannot be worked out');
  });
});
