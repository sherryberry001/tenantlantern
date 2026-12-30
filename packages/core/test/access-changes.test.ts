import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessChanges, comparePeople, type Datasets, leaverPlan } from '../src/index';

const now = new Date('2026-12-28T09:00:00Z'), demo = () => structuredClone(generateDatasets(PROFILES[0]!, now));
const GA = '62e90394-69f5-4237-9190-012177145e10';
const run = (edit: (a: Datasets, b: Datasets) => void) => { const b = demo(), a = demo(); edit(a, b); return accessChanges(b, a); };
const said = (r: ReturnType<typeof accessChanges>) => r.changes.map((c) => [c.priority, c.what, c.who]);

describe('changes between two assessments', () => {
  it('says nothing when nothing changed', () => { expect(run(() => {})).toMatchObject({ changes: [], gaps: [] }); });
  it('reports roles in both directions', () => {
    const u = demo().users.data![30]!, r = { id: 'n', principalId: u.id, principalName: u.displayName, principalType: 'user' as const, roleId: GA, roleName: 'Global Administrator', scope: '/' };
    expect(said(run((a) => { a.roleAssignments.data!.push(r); }))).toEqual([['high', 'Role given', u.displayName]]);
    expect(said(run((_, b) => { b.roleAssignments.data!.push(r); }))).toEqual([['low', 'Role removed', u.displayName]]);
    expect(run((a, b) => { a.roleAssignments.data!.push({ ...r, id: 'other' }); b.roleAssignments.data!.push(r); }).changes).toEqual([]);
  });
  it('reports people who join, leave and take over a team', () => {
    const g = demo().groups.data!.find((x) => x.guestIds.length && x.ownerIds!.length === 2)!, at = (d: Datasets) => d.groups.data!.find((x) => x.id === g.id)!;
    const name = (id: string) => demo().users.data!.find((u) => u.id === id)!.displayName, plain = g.memberIds!.find((x) => !g.ownerIds!.includes(x) && !g.guestIds.includes(x))!;
    expect(said(run((_, b) => { at(b).memberIds = g.memberIds!.filter((x) => x !== g.guestIds[0]); }))).toEqual([['medium', 'Guest joined', name(g.guestIds[0]!)]]);
    expect(said(run((a) => { at(a).memberIds = g.memberIds!.filter((x) => x !== plain); }))).toEqual([['low', 'Member left', name(plain)]]);
    expect(said(run((a) => { at(a).ownerIds!.push(plain); }))).toEqual([['medium', 'Member became owner', name(plain)]]);
    expect(said(run((a) => { at(a).ownerIds = []; })).map((x) => x[1])).toContain('Lost its last owner');
    expect(said(run((a, b) => { at(a).visibility = 'Public'; at(b).visibility = 'Private'; }))).toEqual([['high', 'Opened to everyone', g.displayName]]);
  });
  it('gives a new account one row that names its teams', () => {
    const guest = demo().users.data!.find((u) => u.userType === 'Guest' && demo().groups.data!.some((g) => g.guestIds.includes(u.id)))!;
    const drop = (d: Datasets) => { d.users.data = d.users.data!.filter((u) => u.id !== guest.id); for (const g of d.groups.data!) g.memberIds = g.memberIds!.filter((x) => x !== guest.id); };
    const added = run((_, b) => drop(b)), removed = run((a) => drop(a));
    expect(said(added)).toEqual([['medium', 'New guest', guest.displayName]]); expect(added.changes[0]!.detail).toContain('Is in '); expect(added.changes[0]!.start).toBe(`guest:${guest.id}`);
    expect(said(removed)).toEqual([['low', 'Guest removed', guest.displayName]]); expect(removed.changes[0]!.start).toBeNull();
  });
  it('reports applications, credentials, policies and lost MFA', () => {
    const app = demo().servicePrincipals.data!.find((s) => s.displayName === 'Invoice Sync')!;
    expect(said(run((a) => { a.servicePrincipals.data!.find((s) => s.id === app.id)!.applicationPermissions.push('Mail.Send'); }))).toEqual([['high', 'Application got more access', 'Invoice Sync']]);
    expect(said(run((a) => { a.applications.data![0]!.credentials.push({ keyId: 'new', type: 'secret', startDateTime: null, endDateTime: '2028-01-01T00:00:00Z' }); }))).toEqual([['high', 'New application credential', 'Invoice Sync']]);
    const i = demo().caPolicies.data!.findIndex((p) => p.state === 'enabled'), p = demo().caPolicies.data![i]!, u = demo().users.data![40]!;
    expect(said(run((a) => { a.caPolicies.data![i]!.state = 'enabledForReportingButNotEnforced'; }))).toEqual([['high', 'Policy no longer enforced', p.displayName]]);
    expect(said(run((a) => { a.caPolicies.data!.splice(i, 1); }))).toEqual([['high', 'Policy removed', p.displayName]]);
    const ex = run((a) => { const q = a.caPolicies.data![i]!; q.excludeUsers = [...q.excludeUsers, u.id]; }); expect(said(ex)).toEqual([['high', 'New exception in a policy', p.displayName]]); expect(ex.changes[0]!.detail).toBe(u.displayName);
    expect(said(run((a) => { a.caPolicies.data![i]!.displayName = 'Renamed'; }))).toEqual([]);
    const k = demo().mfaRegistration.data!.findIndex((m) => m.isMfaRegistered && !m.isAdmin); expect(said(run((a) => { a.mfaRegistration.data![k]!.isMfaRegistered = false; })).map((x) => x[1])).toEqual(['No longer has MFA']);
  });
});

describe('changes never turn missing data into an event', () => {
  const KEYS = ['users', 'groups', 'roleAssignments', 'servicePrincipals', 'applications', 'caPolicies', 'mfaRegistration'] as const;
  it('compares nothing that one side could not read', () => {
    for (const k of KEYS) for (const side of [0, 1]) for (const status of ['forbidden', 'error', 'not_collected', 'unlicensed'] as const) {
      const r = run((a, b) => { Object.assign([a, b][side]![k], { status, data: null }); }); expect(r.changes, `${k} ${status}`).toEqual([]); expect(r.gaps.length).toBeGreaterThan(0);
    }
  });
  it('does not say new or removed when a list was cut', () => {
    const half = <T,>(x: T[]) => x.slice(0, Math.floor(x.length / 2));
    for (const k of ['roleAssignments', 'servicePrincipals', 'applications', 'caPolicies'] as const) for (const side of [0, 1]) {
      const r = run((a, b) => { const d = [a, b][side]![k]; Object.assign(d, { status: 'partial', data: half(d.data as unknown[]) }); }); expect(r.changes, k).toEqual([]); expect(r.gaps.join()).toContain('only partly read');
    }
  });
  it('still compares accounts when only sign-in activity is missing', () => {
    const u = demo().users.data![50]!, r = run((a, b) => { a.users.status = b.users.status = 'partial'; b.users.data = b.users.data!.filter((x) => x.id !== u.id); for (const g of b.groups.data!) g.memberIds = g.memberIds!.filter((x) => x !== u.id); });
    expect(said(r)).toEqual([['low', 'New account', u.displayName]]);
  });
  it('skips groups without a member list on either side', () => {
    const r = run((_, b) => { for (const g of b.groups.data!) { delete g.memberIds; delete g.ownerIds; } }); expect(r.changes).toEqual([]); expect(r.gaps.join()).toContain('had no member list');
  });
  it('has something to show in every demo tenant', () => {
    for (const p of PROFILES) { const r = accessChanges(generateDatasets(p, new Date(now.getTime() - 30 * 86_400_000), 5), generateDatasets(p, now)); expect(r.changes.length, p.name).toBeGreaterThan(3); for (const c of r.changes) expect(c.who && c.detail, JSON.stringify(c)).toBeTruthy(); }
  });
});

describe('when a person leaves', () => {
  const d = demo(), id = (u: { id: string }) => `user:${u.id}`, titles = (x: Datasets, u: { id: string }) => leaverPlan(x, id(u))!.steps.map((s) => s.title);
  it('asks for a new owner only when nobody else can sign in', () => {
    const x = demo(), g = x.groups.data!.find((y) => y.ownerIds!.length === 2 && y.ownerIds!.every((o) => x.users.data!.find((u) => u.id === o)!.accountEnabled))!, [a, b] = g.ownerIds!;
    const has = () => leaverPlan(x, `user:${a}`)!.steps.find((s) => s.title === 'Choose a new owner')?.items.some((i) => i.name === g.displayName) ?? false;
    expect(has()).toBe(false); x.users.data!.find((u) => u.id === b)!.accountEnabled = false; expect(has()).toBe(true);
  });
  it('warns before the last Global Administrator goes', () => {
    const x = demo(), ga = x.roleAssignments.data!.filter((r) => r.roleId === GA), first = ga[0]!; expect(titles(x, { id: first.principalId })[0]).not.toContain('Global Administrator');
    x.roleAssignments.data = x.roleAssignments.data!.filter((r) => r.roleId !== GA || r === first); expect(titles(x, { id: first.principalId })[0]).toContain('Give someone else Global Administrator');
  });
  it('tells synced accounts apart, and finds policies that name the person', () => {
    const synced = d.users.data!.find((u) => u.onPremisesSyncEnabled && u.accountEnabled)!; expect(titles(d, synced).join()).toContain('local Active Directory');
    const out = d.caPolicies.data![0]!.excludeUsers[0]!; expect(titles(d, { id: out })).toContain('Clean up Conditional Access');
  });
  it('says what it could not read, and only answers for people', () => {
    const x = demo(), u = x.users.data![0]!; for (const k of ['groups', 'roleAssignments', 'caPolicies', 'skus'] as const) { const y = demo(); Object.assign(y[k], { status: 'forbidden', data: null }); expect(leaverPlan(y, id(u))!.gaps.length, k).toBeGreaterThan(0); }
    expect(leaverPlan(x, `group:${x.groups.data![0]!.id}`)).toBeNull(); expect(leaverPlan(x, 'user:nobody')).toBeNull();
  });
});

describe('two people side by side', () => {
  const d = demo(), [a, b] = d.users.data!.filter((u) => u.userType === 'Member' && d.groups.data!.some((g) => g.memberIds!.includes(u.id))) as [{ id: string }, { id: string }];
  it('gives mirrored answers', () => {
    const x = comparePeople(d, `user:${a.id}`, `user:${b.id}`)!, y = comparePeople(d, `user:${b.id}`, `user:${a.id}`)!, n = (r: typeof x, k: string) => r.rows.filter((q) => q.difference === k).map((q) => q.id).sort();
    expect(n(x, 'Only first')).toEqual(n(y, 'Only second')); expect(n(x, 'Same')).toEqual(n(y, 'Same')); expect(x.rows.length).toBeGreaterThan(0);
    for (const r of x.rows) expect(r.a === r.b).toBe(r.difference === 'Same');
  });
  it('does not compare a person with themself or with something else', () => { expect(comparePeople(d, `user:${a.id}`, `user:${a.id}`)).toBeNull(); expect(comparePeople(d, `user:${a.id}`, `group:${d.groups.data![0]!.id}`)).toBeNull(); });
});
