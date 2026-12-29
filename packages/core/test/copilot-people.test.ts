import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type CopilotPerson, copilotPeople, DEFAULT_SETTINGS, type Datasets, GLOBAL_ADMIN, pilotGroup } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), demo = () => structuredClone(generateDatasets(PROFILES[0]!, now)), ask = (d: Datasets) => copilotPeople(d, now, DEFAULT_SETTINGS)!;
/** A person with nothing in the way, to change one thing at a time. */
const clean = () => { const d = demo(), p = ask(d).people.find((x) => x.state === 'ready' && !x.hasCopilot)!, id = p.id.slice(5); return { d, id, at: () => ask(d).people.find((x) => x.id === p.id) as CopilotPerson }; };

describe('Copilot, person by person', () => {
  it('only counts people with an account that is on and a paid licence', () => {
    const d = demo(), c = ask(d), users = new Map(d.users.data!.map((u) => [`user:${u.id}`, u])); expect(c.people.length).toBeGreaterThan(20); for (const p of c.people) expect(users.get(p.id)).toMatchObject({ userType: 'Member', accountEnabled: true });
    expect(c.people.length + c.skipped).toBe(d.users.data!.filter((u) => u.userType === 'Member' && u.accountEnabled).length); expect(new Set(c.people.map((p) => p.state)).size).toBeGreaterThan(1);
  });
  it('names each thing that is in the way', () => {
    for (const [change, text] of [
      [(d: Datasets, id: string) => { d.mfaRegistration.data!.find((m) => m.id === id)!.isMfaRegistered = false; }, 'Register MFA'],
      [(d: Datasets, id: string) => { d.riskyUsers.data!.push({ id, userPrincipalName: '', riskLevel: 'high', riskState: 'atRisk', riskLastUpdated: '' }); }, 'at high risk'],
      [(d: Datasets, id: string) => { d.roleAssignments.data!.push({ id: 'x', principalId: id, principalName: '', principalType: 'user', roleId: GLOBAL_ADMIN, roleName: 'Global Administrator', scope: '/' }); }, 'Global Administrator'],
      [(d: Datasets, id: string) => { d.users.data!.find((u) => u.id === id)!.lastSignIn = '2026-01-01T00:00:00Z'; }, 'Not signed in for 362 days'],
    ] as const) { const x = clean(); change(x.d, x.id); expect(x.at()).toMatchObject({ state: 'fix', first: [expect.stringContaining(text)] }); }
    const x = clean(); x.d.riskyUsers.data!.push({ id: x.id, userPrincipalName: '', riskLevel: 'high', riskState: 'remediated', riskLastUpdated: '' }); expect(x.at().state).toBe('ready');
    const y = clean(); for (let i = 0; i < 40; i++) y.d.groups.data!.push({ ...y.d.groups.data![0]!, id: `g${i}`, memberIds: [y.id], ownerIds: [] }); expect(y.at()).toMatchObject({ state: 'tidy' });
  });
  it('never calls someone ready when the data is missing', () => {
    for (const k of ['mfaRegistration', 'groups'] as const) { const d = demo(); d[k] = { ...d[k], status: 'forbidden', data: null } as never; expect(ask(d).people.some((p) => p.state === 'ready'), k).toBe(false); expect(ask(d).people.some((p) => p.state === 'unknown'), k).toBe(true); }
    const x = clean(); x.d.mfaRegistration.data = x.d.mfaRegistration.data!.filter((m) => m.id !== x.id); expect(x.at().state).toBe('unknown'); const y = clean(); y.d.users.data!.find((u) => u.id === y.id)!.lastSignIn = undefined; expect(y.at().state).toBe('unknown');
    const d = demo(); for (const k of ['roleAssignments', 'riskyUsers', 'skus'] as const) d[k] = { ...d[k], status: 'forbidden', data: null } as never; expect(ask(d).gaps).toHaveLength(3); expect(ask(d).free).toBeNull();
    d.users = { ...d.users, status: 'error', data: null } as never; expect(copilotPeople(d, now, DEFAULT_SETTINGS)).toBeNull();
  });
  it('puts people who already have Copilot and a problem first', () => { const p = ask(demo()).people, last = p.map((x) => x.hasCopilot && x.state !== 'ready').lastIndexOf(true); expect(p.slice(0, last + 1).every((x) => x.hasCopilot && x.state !== 'ready')).toBe(true); });
  it('suggests ready people without Copilot who cover the most teams', () => {
    const d = demo(), c = ask(d), g = pilotGroup(d, c, 10); expect(g.people).toHaveLength(10); expect(new Set(g.people.map((p) => p.id)).size).toBe(10); expect(g.people.every((p) => p.state === 'ready' && !p.hasCopilot)).toBe(true); expect(pilotGroup(d, c, 10)).toEqual(g);
    const reach = (ids: string[]) => new Set(d.groups.data!.filter((x) => [...x.memberIds!, ...x.ownerIds!].some((m) => ids.includes(`user:${m}`))).map((x) => x.id)).size; expect(g.covered).toBe(reach(g.people.map((p) => p.id))); expect(g.covered).toBeGreaterThanOrEqual(reach(c.people.filter((p) => p.state === 'ready' && !p.hasCopilot).slice(0, 10).map((p) => p.id)));
    expect(pilotGroup(d, c, 100_000).people).toHaveLength(c.people.filter((p) => p.state === 'ready' && !p.hasCopilot).length); expect(pilotGroup(d, { ...c, people: [] }, 10)).toMatchObject({ people: [], covered: 0 });
  });
});
