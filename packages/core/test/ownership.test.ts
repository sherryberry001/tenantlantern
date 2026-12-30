import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, ownership } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString(), guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const account = (i: number, x: object = {}) => ({ id: guid(i), displayName: `P${i}`, userPrincipalName: `p${i}@example.com`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(i), ...x });
const group = (i: number, owners: number[], members: number[], x: object = {}) => ({ id: guid(i), displayName: `G${i}`, visibility: 'Private', ownerCount: owners.length, memberCount: members.length, guestIds: [], ownerIds: owners.map(guid), memberIds: members.map(guid), sensitivityLabel: null, isTeam: true, ...x });
function make(users: object[], groups: object[]): Datasets { const d = structuredClone(generateDatasets(PROFILES[0]!, now)); d.users = { ...d.users, status: 'ok', data: users } as never; d.groups = { ...d.groups, status: 'ok', data: groups } as never; return d; }
const ask = (d: Datasets) => ownership(d, now, 90)!, row = (d: Datasets, i: number) => ask(d).rows.find((r) => r.name === `G${i}`);

describe('ownership', () => {
  it('counts only owners who are still around', () => {
    const d = make([account(1), account(2), account(3, { accountEnabled: false }), account(4, { lastSignIn: ago(200) }), account(5, { lastSignIn: undefined })], [group(20, [1, 2], [1, 2]), group(21, [1, 3], [1, 3]), group(22, [3, 4], [2]), group(23, [], [1]), group(24, [1, 5], []), group(25, [1, 99], [])]), o = ask(d);
    expect(o.rows.map((r) => [r.name, r.state]).sort()).toEqual([['G21', 'One person'], ['G22', 'Nobody'], ['G23', 'Nobody'], ['G25', 'One person']]); expect(o.rows[0]!.state).toBe('Nobody'); expect(o).toMatchObject({ hidden: 3, total: 6 });
    expect(row(d, 21)!.owners).toBe('P1. P3 is turned off'); expect(row(d, 22)!.owners).toContain('P4 has not signed in for 90 days'); expect(row(d, 23)!.owners).toBe('No owner'); expect(row(d, 25)!.owners).toContain('is gone');
  });
  it('suggests active members, those who own something first, and never a guest or a busy one', () => {
    const many = Array.from({ length: 8 }, (_, i) => group(40 + i, [6, 1], []));
    const d = make([account(1), account(2), account(3), account(4, { userType: 'Guest', externalUserState: 'Accepted' }), account(5, { lastSignIn: null }), account(6), account(7, { accountEnabled: false }), account(8), account(9)], [group(20, [1], [1, 2, 3, 4, 5, 6, 7, 8, 9]), group(21, [3, 1], [])].concat(many));
    expect(row(d, 20)!.suggested.map((s) => [s.name, s.why])).toEqual([['P3', 'owns 1 other'], ['P2', 'signed in 2 days ago'], ['P8', 'signed in 8 days ago']]);
    const { script, scripted } = ask(d); expect(scripted).toBe(1); expect(script).toContain(`User = '${guid(3)}'`); expect(script).toContain('SupportsShouldProcess');
  });
  it('spreads the first choice', () => {
    const d = make([account(1), account(2), account(3)], [group(20, [1], [2, 3]), group(21, [1], [2, 3]), group(22, [1], [2, 3])]); expect(ask(d).rows.map((r) => r.suggested[0]!.name)).toEqual(['P2', 'P3', 'P2']);
    const busy = make([account(1), account(2)], Array.from({ length: 12 }, (_, i) => group(20 + i, [1], [2]))); expect(ask(busy).scripted).toBe(8);
  });
  it('writes to the people who are alone, the one with most first', () => {
    const { alone } = ask(make([account(1), account(2), account(3)], [group(20, [1], [1, 2, 3]), group(21, [2], [2]), group(22, [2], [2])]));
    expect(alone.map((a) => [a.name, a.spaces.length])).toEqual([['P2', 2], ['P1', 1]]); expect(alone[1]!.message).toContain('- G20. Perhaps P2 or P3'); expect(alone[1]!.message).not.toMatch(/[—!]/);
  });
  it('says what is missing, and keeps names out of the script', () => {
    const d = make([account(1, { lastSignIn: undefined, displayName: "x'; Remove-Item" })], [group(20, [1], [1], { ownerIds: undefined }), group(21, [1], [1])]), o = ask(d);
    expect(o.gaps.join()).toMatch(/1 group could not be read.*Sign-in activity/); expect(o.rows.map((r) => r.name)).toEqual(['G21']); expect(o.script).toBeNull();
    d.users = { ...d.users, status: 'partial', data: [] as never }; expect(ask(d).rows[0]!.state).toBe('One person');
    d.groups = { ...d.groups, status: 'forbidden', data: null }; expect(ownership(d, now, 90)).toBeNull();
  });
});
