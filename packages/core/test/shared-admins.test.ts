import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { ACTS, type AccountKind, changeQuestions, type Datasets, namesNobody, roleReview, sharedAdmins, withKinds } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString(), GA = '62e90394-69f5-4237-9190-012177145e10', org = { id: 'o', displayName: 'Northfield Bygg AB', domains: ['northfieldbygg.example'] };
const user = (x: object = {}) => ({ id: 'u1', displayName: 'IT Admin', userPrincipalName: 'itadmin@northfieldbygg.example', userType: 'Member', accountEnabled: true, createdDateTime: ago(400), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1), ...x });
const event = (activity: string, x: object = {}) => ({ at: ago(2), activity, by: 'IT Admin', byId: 'u1', app: false, targets: [], ...x });
function make(u: object, log: object[] = [], kinds?: Record<string, AccountKind>, roleId = GA): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({ organisation: org, users: [u], caPolicies: [], roleAssignments: [{ id: 'r', principalId: 'u1', principalName: 'x', principalType: 'user', roleId, roleName: 'Role', scope: '/' }], directoryChanges: log })) d[k] = { ...d[k], status: 'ok', data };
  return withKinds(d as unknown as Datasets, kinds);
}
const rows = (...p: Parameters<typeof make>) => sharedAdmins(make(...p), now)!.rows;

describe('shared admin accounts', () => {
  it('tells a job from a person', () => {
    const f = (displayName: string, local: string) => namesNobody({ displayName, userPrincipalName: `${local}@x.example` }, org);
    for (const x of [['Administrator', 'administrator'], ['IT Admin', 'itadmin'], ['IT-support', 'support'], ['Northfield IT', 'admin'], ['Admin 2', 'admin02'], ['M365 Admin', 'm365admin'], ['Administratör', 'admin'], ['Help Desk', 'helpdesk']] as const) expect(f(...x), x[0]).toBe(true);
    // A person anywhere is enough, and so is a name that only repeats the organisation.
    for (const x of [['Tess Lindgren', 'admin'], ['Admin Tess Lindgren', 'adm.tess'], ['Admin', 'tess.lindgren'], ['Northfield', 'northfield'], ['Test Admin', 'testadmin'], ['Ito Root', 'ito.root'], ['管理者', 'admin'], ['365', '365']] as const) expect(f(...x), x[0]).toBe(false);
    const slow = Date.now(); f('admin'.repeat(200) + 'x', 'a'); expect(Date.now() - slow).toBeLessThan(200);
  });
  it('shows what it was used for, and the smallest role', () => {
    const r = rows(user(), [event('Add conditional access policy'), event('Update conditional access policy'), event('Add member to role'), event('Add app role assignment to service principal'), event('User deleted security info'), event('Add user', { byId: 'other' }), event('Add user', { app: true })])[0]!;
    expect(r).toMatchObject({ changes: 4, marked: false }); expect(r.used.map((u) => [u.what, u.count])).toEqual([['Conditional Access', 2], ['Admin roles', 1], ['App permissions', 1]]);
  });
  it('knows an area for every event that Lantern keeps', () => { for (const a of new Set(Object.values(ACTS).flat(2)).values()) if (a !== 'User deleted security info') expect(rows(user(), [event(a)])[0]!.used, a).toHaveLength(1); });
  it('lists only administrators that can sign in and that nobody has explained', () => {
    for (const x of [{ accountEnabled: false }, { userType: 'Guest' }, { displayName: 'Tess Lindgren' }]) expect(rows(user(x)), JSON.stringify(x)).toEqual([]);
    for (const k of ['emergency', 'service', 'test'] as const) expect(rows(user(), [event('Add user')], { u1: k })).toEqual([]);
    expect(rows(user(), [], undefined, '88d8e3e3-8f55-4a1e-953a-9b9898b8876b')).toEqual([]);
    expect(rows(user({ displayName: 'Tess Lindgren', userPrincipalName: 'tess@x.example', lastSignIn: null }), [], { u1: 'shared' })[0]).toMatchObject({ marked: true });
  });
  it('leaves an unused account to the other advice, unless the log says it did something', () => {
    expect(rows(user({ lastSignIn: null }))).toEqual([]); expect(rows(user({ lastSignIn: ago(200) }))).toEqual([]); expect(rows(user({ lastSignIn: undefined }))).toHaveLength(1); expect(rows(user({ lastSignIn: null }), [event('Add user')])).toHaveLength(1);
  });
  it('says so when data is missing', () => {
    const d = make(user()); Object.assign(d.directoryChanges, { status: 'forbidden', data: null }); const r = sharedAdmins(d, now)!; expect(r.rows[0]!.changes).toBeNull(); expect(r.gaps.join()).toContain('audit log was not read');
    Object.assign(d.roleAssignments, { status: 'partial' }); expect(sharedAdmins(d, now)!.gaps.join()).toContain('admin roles'); Object.assign(d.users, { status: 'forbidden', data: null }); expect(sharedAdmins(d, now)).toBeNull();
  });
  it('reaches the role advice and the messages about changes', () => {
    expect(roleReview(make(user()), now, 90)!.rows[0]).toMatchObject({ advice: 'Ask first' }); expect(roleReview(make(user()), now, 90)!.script).toBeNull();
    const c = [{ id: 1, what: 'Role given', who: 'x', detail: 'y', at: now, byIds: ['u1'], several: false }]; expect(changeQuestions(c, make(user()))!.people[0]!.shared).toBe(true); expect(changeQuestions(c, make(user({ displayName: 'Tess Lindgren' })))!.people[0]!.shared).toBe(false); expect(changeQuestions(c, make(user(), [], { u1: 'service' }))!.people[0]!.shared).toBe(false);
  });
  it('is in one demo tenant, and changes nothing between its assessments', () => {
    expect(PROFILES.map((p) => sharedAdmins(generateDatasets(p, now), now)!.rows.map((r) => r.name))).toEqual([[], ['IT Admin'], []]);
  });
});
