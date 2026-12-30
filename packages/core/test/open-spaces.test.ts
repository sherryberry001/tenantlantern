import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, openSpaces, topicOf } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString(), guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const person = (i: number, x: object = {}) => ({ id: guid(i), displayName: `P${i}`, userPrincipalName: `p${i}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(900), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1), ...x });
const team = (i: number, displayName: string, x: object = {}) => ({ id: guid(i), displayName, visibility: 'Public', ownerCount: 1, memberCount: 2, guestIds: [], ownerIds: [guid(1)], memberIds: [guid(1), guid(2)], sensitivityLabel: null, isTeam: true, ...x });
function make(groups: object[], users: object[] = Array.from({ length: 10 }, (_, i) => person(i + 1))): Datasets { const d = structuredClone(generateDatasets(PROFILES[0]!, now)); for (const [k, data] of Object.entries({ users, groups, siteSharing: [], siteUsage: [] })) (d as never as Record<string, object>)[k] = { ...(d as never as Record<string, object>)[k], status: 'ok', data }; return d; }
const ask = (...p: Parameters<typeof make>) => openSpaces(make(...p), now, 90)!, advice = (r: ReturnType<typeof ask>) => Object.fromEntries(r.rows.map((x) => [x.name, x.advice]));

describe('open to everyone', () => {
  it('reads the subject from the name, as whole words, also in Swedish', () => {
    for (const [name, topic] of [['HR', 'pay and staff'], ['Lönerevision 2027', 'pay and staff'], ['Löner', 'pay and staff'], ['Personalärenden', 'pay and staff'], ['Ekonomiavdelningen', 'money'], ['Kvitton', 'money'], ['Styrelsemöten', 'the board and management'], ['M&A Project Heron', 'the board and management'], ['Kundavtal', null], ['Avtal', 'legal matters'], ['Offerter', 'deals'], ['Chrome', null], ['Three amigos', null], ['Keyboard club', null], ['Personal team', null], ['Forbidden City', null], ['Belöningar', null], ['IT-Säkerhet', 'security']] as const) expect([name, topicOf(name)]).toEqual([name, topic]);
  });
  it('closes the sensitive ones first, and leaves what is meant for everyone', () => {
    const r = ask([team(20, 'Finance'), team(21, 'Project X', { sensitivityLabel: 'Highly Confidential' }), team(22, 'HR News'), team(23, 'Intranet'), team(24, 'Big club', { memberCount: 5 }), team(25, 'Temp'), team(26, 'Project Y'), team(27, 'Group for Answers in Viva Engage – DO NOT DELETE 1'), team(28, 'Payroll', { visibility: 'Private' })]);
    expect(advice(r)).toEqual({ Finance: 'Close first', 'Project X': 'Close first', 'HR News': 'Ask the owner', Intranet: 'Probably for everyone', 'Big club': 'Probably for everyone', Temp: 'Ask the owner', 'Project Y': 'Ask the owner', 'Group for Answers in Viva Engage – DO NOT DELETE 1': 'Leave alone' });
    expect(r).toMatchObject({ total: 9, staff: 10, scripted: 2 }); expect(r.script).toContain(guid(20)); expect(r.script).toContain(guid(21)); expect(r.script).not.toContain(guid(26)); expect(r.script).not.toContain('Finance'); expect(r.rows[0]!.advice).toBe('Close first');
  });
  it('asks one active owner about each team, once', () => {
    const r = ask([team(20, 'A', { ownerIds: [guid(3), guid(2), guid(1)] }), team(21, 'B', { ownerIds: [guid(2)] }), team(22, 'C', { ownerIds: [guid(1), guid(4), guid(5)] }), team(23, 'News', { ownerIds: [guid(2)] })], [person(1, { accountEnabled: false }), person(2), person(3), person(4, { userType: 'Guest' }), person(5, { lastSignIn: ago(200) })]);
    expect(r.asks.map((a) => [a.name, a.spaces])).toEqual([['P2', ['A', 'B']]]); expect(r.rows.find((x) => x.name === 'C')!.owners).toEqual([]);
    expect(r.asks[0]!.message).toContain('- A\n- B\n'); expect(r.asks[0]!.message).not.toMatch(/News|[—!]/);
  });
  it('does not guess when something is missing', () => {
    const d = make([team(20, 'A', { memberCount: 9 })]); d.users = { ...d.users, status: 'forbidden', data: null }; const r = openSpaces(d, now, 90)!; expect(r).toMatchObject({ staff: null, asks: [] }); expect(r.rows[0]!.advice).toBe('Ask the owner'); expect(r.gaps.join()).toContain('who to ask');
    d.groups = { ...d.groups, status: 'partial' }; expect(openSpaces(d, now, 90)!.gaps.join()).toContain('Not all teams'); d.groups = { ...d.groups, status: 'forbidden', data: null }; expect(openSpaces(d, now, 90)).toBeNull();
  });
});
