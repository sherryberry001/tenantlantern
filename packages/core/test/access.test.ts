import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessObjects, accessOf, appReach, collectLive, type Datasets, GraphClient, mapPart, type M365Group, type RoleAssignment, widestAccess } from '../src/index';

const now = new Date('2026-12-28T09:00:00Z'), demo = () => generateDatasets(PROFILES[0]!, now);
const GA = '62e90394-69f5-4237-9190-012177145e10';
const edit = <K extends keyof Datasets>(d: Datasets, k: K, x: Partial<Datasets[K]>): Datasets => ({ ...d, [k]: { ...d[k], ...x } });

describe('access from a person', () => {
  const d = demo(), groups = d.groups.data!, users = d.users.data!, member = users.find((u) => u.userType === 'Member' && groups.some((g) => g.memberIds!.includes(u.id) && !g.ownerIds!.includes(u.id)) && groups.some((g) => g.ownerIds!.includes(u.id)))!;
  it('lists every team, once, with the right level', () => {
    const v = accessOf(d, `user:${member.id}`)!, rows = v.rows.filter((r) => r.start?.startsWith('group:'));
    expect(rows.filter((r) => r.access === 'Owner').map((r) => r.start).sort()).toEqual(groups.filter((g) => g.ownerIds!.includes(member.id)).map((g) => `group:${g.id}`).sort());
    expect(rows.filter((r) => r.access === 'Member').map((r) => r.start).sort()).toEqual(groups.filter((g) => g.memberIds!.includes(member.id) && !g.ownerIds!.includes(member.id)).map((g) => `group:${g.id}`).sort());
    expect(new Set(rows.map((r) => r.start)).size).toBe(rows.length); expect(v.gaps).toEqual([]);
  });
  it('counts public groups for members and never for guests', () => {
    const open = (id: string) => accessOf(d, id)!.rows.filter((r) => r.access === 'Can open').length, guest = users.find((u) => u.userType === 'Guest')!;
    expect(open(`user:${member.id}`)).toBe(groups.filter((g) => g.visibility === 'Public' && !g.memberIds!.includes(member.id)).length); expect(open(`guest:${guest.id}`)).toBe(0);
  });
  it('explains roles, also through a group, and warns about roles that reach every site', () => {
    const role = { roleId: GA, roleName: 'Global Administrator', scope: '/' };
    const roles: RoleAssignment[] = [{ ...role, id: 'a1', principalId: 'grp', principalName: 'Tier 0', principalType: 'group' }, { ...role, id: `a1:${member.id}`, principalId: member.id, principalName: member.displayName, principalType: 'user' }];
    const x = edit(d, 'roleAssignments', { data: roles }), v = accessOf(x, `user:${member.id}`)!;
    expect(v.rows[0]).toMatchObject({ name: 'Global Administrator', access: 'Whole tenant', how: 'Through the group Tier 0' });
    expect(v.edges.map((e) => e.id)).toEqual(expect.arrayContaining([`user:${member.id}>group:grp`, `group:grp>role:${GA}`])); expect(v.edges.map((e) => e.id)).not.toContain(`user:${member.id}>role:${GA}`);
    expect(v.notes.join()).toContain('any SharePoint site');
    const part = accessOf(edit(d, 'roleAssignments', { data: roles.map((r) => ({ ...r, scope: '/administrativeUnits/1' })) }), `user:${member.id}`)!;
    expect(part.rows[0]!.access).toBe('Limited to a part of the tenant'); expect(part.notes.join()).not.toContain('any SharePoint site');
  });
});

describe('access never hides what is missing', () => {
  const d = demo(), id = `user:${d.users.data!.find((u) => u.userType === 'Member')!.id}`;
  const without = (gs: M365Group[], n: number) => gs.map((g, i) => (i < n ? { ...g, memberIds: undefined, ownerIds: undefined } : g));
  it('says so when groups or roles could not be read', () => {
    for (const status of ['forbidden', 'error', 'not_collected'] as const) {
      const g = accessOf(edit(d, 'groups', { status }), id)!; expect(g.gaps.join()).toContain('could not be read'); expect(g.rows.some((r) => r.start?.startsWith('group:'))).toBe(false);
      expect(accessOf(edit(d, 'roleAssignments', { status }), id)!.gaps.join()).toContain('Role assignments');
    }
  });
  it('says so when members are missing, for some or for all', () => {
    const gs = d.groups.data!;
    expect(accessOf(edit(d, 'groups', { data: without(gs, 1) }), id)!.gaps.join()).toContain(gs[0]!.displayName);
    expect(accessOf(edit(d, 'groups', { data: without(gs, gs.length) }), id)!.gaps.join()).toContain('Run a new assessment');
    expect(accessOf(edit(d, 'groups', { data: without(gs, 1) }), `group:${gs[0]!.id}`)!.gaps.join()).toContain('members of this group');
    expect(widestAccess(edit(d, 'groups', { data: without(gs, gs.length) })).every((p) => p.spaces === 0)).toBe(true);
  });
  it('says so when sharing links were not read', () => { expect(accessOf(edit(d, 'siteSharing', { status: 'not_collected' }), `group:${d.groups.data![0]!.id}`)!.gaps.join()).toContain('Sharing links'); });
  it('has no answer for an unknown object', () => { for (const x of ['', 'user:', 'user:x', 'group:1', 'nonsense']) expect(accessOf(d, x)).toBeNull(); });
});

describe('access to a team, a role and from an application', () => {
  const d = demo();
  it('agrees in both directions', () => {
    for (const g of d.groups.data!) for (const r of accessOf(d, `group:${g.id}`)!.rows.filter((x) => x.start)) expect(accessOf(d, r.start!)!.rows.find((x) => x.start === `group:${g.id}`)?.access).toBe(r.access);
  });
  it('gives every object an answer, with a source on every line', () => {
    for (const p of PROFILES) { const x = generateDatasets(p, now); for (const o of accessObjects(x)) { const v = accessOf(x, o.id)!; expect(v.start.id).toBe(o.id); const ids = new Set(v.nodes.map((n) => n.id)); for (const e of v.edges) { expect(ids.has(e.from) && ids.has(e.to)).toBe(true); expect(e.source.record).toBeTruthy(); } } }
  }, 30_000);
  it('lists every holder of a role and describes application permissions', () => {
    expect(accessOf(d, `role:${GA}`)!.rows).toHaveLength(d.roleAssignments.data!.filter((r) => r.roleId === GA).length);
    const app = d.servicePrincipals.data!.find((s) => s.applicationPermissions.includes('Sites.FullControl.All'))!; expect(accessOf(d, `app:${app.id}`)!.rows.map((r) => r.access)).toContain('Every SharePoint site');
    expect(appReach('Sites.Selected')).not.toBe(appReach('Sites.Read.All')); expect(appReach('Something.New')).toContain('reference');
  });
  it('cuts a large map without leaving loose objects', () => {
    const big = [...d.groups.data!].sort((a, b) => b.memberCount - a.memberCount)[0]!, v = accessOf(d, `group:${big.id}`)!, m = mapPart(v, 10), linked = new Set(m.edges.flatMap((e) => [e.from, e.to]));
    expect(m.nodes.filter((n) => n.type === 'user' || n.type === 'guest')).toHaveLength(10); expect(m.nodes.some((n) => n.type === 'site')).toBe(true); expect(m.hidden).toBe(v.nodes.length - m.nodes.length); expect(m.hidden).toBeGreaterThan(0); expect(m.nodes.every((n) => linked.has(n.id))).toBe(true);
  });
});

describe('collecting members', () => {
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s });
  const run = async (members: (url: string) => Response, owners = [{ id: 'o1' }]) => {
    const f = async (u: unknown) => { const url = String(u); return url.includes('/members/') ? members(url) : url.includes('/owners?') ? json({ value: Array.from({ length: 25 }, (_, i) => ({ id: `o${i}` })) }) : /\/groups\?/.test(url) ? json({ value: [{ id: 'g1', displayName: 'G', visibility: 'Private', owners }] }) : json({ value: [] }); };
    return (await collectLive(new GraphClient({ getToken: async () => 't', fetch: f as unknown as typeof fetch, sleep: async () => {} }), ['core'])).groups;
  };
  const two = () => json({ value: [{ id: 'm1', userType: 'Member' }, { id: 'x1', userType: 'Guest' }] });
  it('stores who is in the group', async () => { expect((await run(two)).data![0]).toMatchObject({ memberIds: ['m1', 'x1'], ownerIds: ['o1'], guestIds: ['x1'], memberCount: 2 }); });
  it('reads all owners when the first answer is full', async () => { expect((await run(two, Array.from({ length: 20 }, (_, i) => ({ id: `o${i}` })))).data![0]!.ownerIds).toHaveLength(25); });
  it('leaves the list out instead of storing half of it', async () => {
    const failed = await run(() => json({ error: { code: 'x', message: 'x' } }, 403)); expect(failed.status).toBe('partial'); expect(failed.data![0]!.memberIds).toBeUndefined();
    const large = await run(() => json({ value: Array.from({ length: 5001 }, (_, i) => ({ id: `m${i}` })) })); expect(large.status).toBe('partial'); expect(large.data![0]!.memberIds).toBeUndefined(); expect(large.data![0]!.memberCount).toBe(5001);
  });
});
