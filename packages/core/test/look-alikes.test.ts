import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, DEFAULT_SETTINGS, lookAlikes } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, base = generateDatasets(PROFILES[1]!, now), RECENT = '2026-12-20', OLD = '2022-03-08';
type Row = { name: string; people?: number[] | null; last?: string | null; files?: number; open?: boolean; guests?: number; owners?: number[]; missing?: true };
const user = (i: number, x = {}) => ({ id: guid(i), displayName: `Person ${i}`, userPrincipalName: `p${i}@northfield.example`, userType: 'Member' as const, accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const data = (rows: Row[], x: object = {}): Datasets => ({ ...base, organisation: { ...base.organisation, status: 'ok', data: { ...base.organisation.data!, displayName: 'Northfield AB', domains: ['northfield.example'] } }, users: { status: 'ok', data: Array.from({ length: 40 }, (_, i) => user(i + 1, i === 2 ? { accountEnabled: false } : {})) },
  groups: { status: 'ok', data: rows.map((r, i) => ({ id: guid(100 + i), displayName: r.name, visibility: r.open ? 'Public' : 'Private', ownerCount: 1, memberCount: r.people?.length ?? 3, guestIds: Array.from({ length: r.guests ?? 0 }, (_, k) => guid(900 + k)), ...(r.people === null ? {} : { memberIds: (r.people ?? [1, 2]).map(guid) }), ownerIds: (r.owners ?? [1]).map(guid), sensitivityLabel: null, isTeam: true })) },
  groupActivity: { status: 'ok', data: rows.flatMap((r, i) => (r.missing ? [] : [{ id: guid(100 + i), group: r.last === undefined ? RECENT : r.last, team: null, files: r.files ?? 5, storageBytes: 1 }])) }, roleAssignments: { status: 'ok', data: [] }, caPolicies: { status: 'ok', data: [] }, ...x }) as unknown as Datasets;
const of = (rows: Row[], x = {}, lang: 'en' | 'sv' = 'en') => lookAlikes(data(rows, x), now, DEFAULT_SETTINGS, lang)!, names = (...xs: string[]) => of(xs.map((name) => ({ name }))).sets.map((s) => [s.alike, s.teams.length]);

describe('teams that look alike', () => {
  it('compares what the name is about', () => {
    expect(names('Sales', 'sales ')).toEqual([['Same name', 2]]); for (const [a, b] of [['Sales', 'Sales Team'], ['Teknik', 'Teknikgruppen'], ['Säljteamet', 'salj'], ['Northfield Sales', 'Sales'], ['Finance', 'Finance (old)']] as const) expect(names(a, b), a).toEqual([['Similar name', 2]]);
    for (const [a, b] of [['Budget 2026', 'Budget 2027'], ['Project Osprey', 'Project Merlin'], ['Team', 'Group'], ['Warehouse North', 'Warehouse South'], ['Steam', 'S']] as const) expect(names(a, b), a).toEqual([]);
    expect(names('All Company', 'All Company', 'Group for Answers in Viva Engage 1', 'Group for Answers in Viva Engage 1')).toEqual([]);
  });
  it('needs the same people when one name is a part of the other', () => {
    const two = (a: number[] | null, b: number[] | null) => of([{ name: 'Pyramid', people: a }, { name: 'SE Pyramid', people: b }]).sets.length; expect(two([1, 2, 4], [1, 2, 5, 6])).toBe(1); expect(two([1, 2, 4], [1, 7, 8, 9])).toBe(0); expect(two([1], [1, 2])).toBe(0); expect(two(null, [1, 2])).toBe(0);
  });
  it('finds the same people under other names, but not in small teams or teams for everyone', () => {
    const six = [1, 2, 4, 5, 6, 7], set = (a: number[], b: number[]) => of([{ name: 'Alpha', people: a }, { name: 'Beta', people: b }]).sets; expect(set(six, [...six.slice(1), 1])).toMatchObject([{ alike: 'Same people', advice: 'Ask if both are needed' }]); expect(set([1, 2, 4, 5, 6, 7, 8, 9, 10], [1, 2, 4, 5, 6, 7, 8, 9, 11])).toHaveLength(1); expect(set(six, [1, 2, 4, 5, 8, 9])).toEqual([]);
    expect(set([1, 2, 4], [1, 2, 4])).toEqual([]); const all = Array.from({ length: 38 }, (_, i) => i + 1); expect(set(all, all)).toEqual([]);
  });
  it('gives advice that fits, and says which one to keep', () => {
    const one = (a: Partial<Row>, b: Partial<Row>, x = {}) => of([{ name: 'Sales', ...a }, { name: 'Sales Team', ...b }], x).sets[0]!, kept = (s: ReturnType<typeof one>) => s.teams.filter((t) => t.keep).map((t) => t.name);
    const old = one({ last: OLD, files: 900 }, {}); expect(old.advice).toBe('Close the old one'); expect(kept(old)).toEqual(['Sales Team']); const both = one({}, { files: 90 }); expect(both.advice).toBe('Choose one'); expect(kept(both)).toEqual(['Sales Team']); expect(both.why).toContain('2 people are in both');
    expect(one({ open: true }, {})).toMatchObject({ advice: 'Easy to mix up', why: expect.stringContaining('Everyone here can open one') }); expect(one({}, { guests: 2 }).why).toContain('Only one of them has guests'); expect(kept(one({}, { guests: 2 }))).toEqual([]); expect(one({ open: true, last: OLD }, {}).advice).toBe('Close the old one');
    expect(one({ people: [1, 2] }, { people: [4, 5] }).advice).toBe('Give a clearer name'); expect(one({ last: OLD }, { last: null }).why).toContain('None of them has been used');
    const p = { ...base.caPolicies.data![0]!, displayName: 'MFA', includeGroups: [guid(100)], excludeGroups: [] }, used = one({ last: OLD }, {}, { caPolicies: { status: 'ok', data: [p] } }); expect(used.advice).not.toBe('Close the old one'); expect(kept(used)).toEqual(['Sales']); expect(used.teams[0]!.uses).toEqual(['the sign-in policy MFA']);
  });
  it('does not choose when the data is missing', () => {
    const r = of([{ name: 'Sales', missing: true }, { name: 'Sales Team' }]).sets[0]!; expect(r).toMatchObject({ advice: 'Choose one', why: expect.stringContaining('not known which one') }); expect(r.teams.some((t) => t.keep)).toBe(false); expect(of([{ name: 'A', people: null }, { name: 'B' }]).gaps[0]).toContain('1 team or group could not be read');
    const no = { status: 'forbidden', data: null }, bare = of([{ name: 'Sales' }, { name: 'Sales' }], { groupActivity: no, users: no }); expect(bare.gaps).toHaveLength(2); expect(bare.asks).toEqual([]); expect(bare.sets).toHaveLength(1); expect(lookAlikes(data([], { groups: no }), now, DEFAULT_SETTINGS)).toBeNull();
  });
  it('asks one active owner, in two languages', () => {
    const rows = [{ name: 'Sales', owners: [3, 4] }, { name: 'Sales', owners: [4, 2] }, { name: 'Quality', owners: [3] }, { name: 'Quality Team', owners: [3] }], r = of(rows); expect(r.asks).toMatchObject([{ name: 'Person 4', sets: 1, teams: ['2 named Sales'] }]); expect(r.asks[0]!.message).toContain('- Sales (team, last used 20 December 2026, 5 files)'); expect(of(rows, {}, 'sv').asks[0]!.message).toContain('vilken ska vi behålla'); expect(JSON.stringify(r)).not.toMatch(/[—!]/);
  });
  it('is fast with thousands of teams', () => {
    const rows = Array.from({ length: 6000 }, (_, i) => ({ name: `Thing${i}x`, people: Array.from({ length: 12 }, (_, k) => ((i * 7 + k * k * 13 + (i % 97) * k) % 3000) + 1) })), t = performance.now(); of(rows); expect(performance.now() - t).toBeLessThan(5000);
  });
});
