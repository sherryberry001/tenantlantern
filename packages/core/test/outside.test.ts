import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, homeDomain, outsideCompanies } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const person = (id: string, x: object = {}) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(900), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1), ...x });
const guest = (id: string, domain: string, x: object = {}) => person(id, { userPrincipalName: `${id}_${domain}#EXT#@x.example`, userType: 'Guest', externalUserState: 'Accepted', ...x });
const team = (id: string, ownerIds: string[], guestIds: string[], x: object = {}) => ({ id, displayName: `Team ${id}`, visibility: 'Private', ownerCount: ownerIds.length, memberCount: guestIds.length, guestIds, ownerIds, memberIds: [...ownerIds, ...guestIds], sensitivityLabel: null, isTeam: true, ...x });
function make(users: object[], groups: object[] = [], roles: object[] = []): Datasets { const d = structuredClone(generateDatasets(PROFILES[0]!, now)); d.users = { ...d.users, status: 'ok', data: users } as never; d.groups = { ...d.groups, status: 'ok', data: groups } as never; d.roleAssignments = { ...d.roleAssignments, status: 'ok', data: roles } as never; return d; }
const ask = (...p: Parameters<typeof make>) => outsideCompanies(make(...p), now, 90)!, row = (o: ReturnType<typeof ask>, name: string) => o.rows.find((r) => r.name === name)!;

describe('outside companies', () => {
  it('reads the home domain from the account name', () => {
    expect(homeDomain('anna_contoso.com#EXT#@x.onmicrosoft.com')).toBe('contoso.com'); expect(homeDomain('anna_b_sub.Contoso.co.uk#EXT#@x.example')).toBe('sub.contoso.co.uk');
    expect(homeDomain('anna@contoso.com')).toBeNull(); expect(homeDomain('odd#EXT#@x.example')).toBeNull();
  });
  it('knows companies from private mail, and places where nobody is left', () => {
    const o = ask([person('me'), guest('a', 'fab.example'), guest('b', 'fab.example', { lastSignIn: ago(200) }), guest('c', 'old.example', { lastSignIn: ago(200) }), guest('d', 'old.example', { accountEnabled: false }), guest('e', 'gmail.com'), guest('f', 'new.example', { externalUserState: 'PendingAcceptance', lastSignIn: null, createdDateTime: ago(40) }), guest('g', 'dark.example', { lastSignIn: undefined }), person('h', { userType: 'Guest' })]);
    expect(Object.fromEntries(o.rows.map((r) => [r.name, r.state]))).toEqual({ 'old.example': 'Nobody signs in', 'new.example': 'Waiting', 'dark.example': 'Not known', 'fab.example': 'In use', 'gmail.com': 'In use', 'Not known': 'In use' });
    expect(o.rows[0]!.name).toBe('old.example'); expect(row(o, 'gmail.com').kind).toBe('Private mail'); expect(o.domains).toEqual(['fab.example']); expect(o.people).toBe(8);
    expect(row(o, 'fab.example').look).toEqual(['1 of 2 does not sign in any more']); expect(row(o, 'old.example').look).toEqual(['1 account is turned off']); expect(row(o, 'new.example').look).toEqual(['1 invitation older than 30 days']); expect(o.gaps.join()).toContain('Sign-in activity');
  });
  it('points out admin roles and outside accounts that count as members', () => {
    const o = ask([guest('a', 'fab.example', { userType: 'Member' })], [], [{ id: 'r', principalId: 'a', principalName: '', principalType: 'user', roleId: 'x', roleName: 'Reader', scope: '/' }]); expect(row(o, 'fab.example').look).toEqual(['1 person has an admin role', '1 person counts as a member, not as a guest']);
  });
  it('puts an open invitation with an admin role first', () => {
    const o = ask([guest('a', 'old.example', { lastSignIn: ago(200) }), guest('b', 'fab.example'), guest('c', 'fab.example', { externalUserState: 'PendingAcceptance', lastSignIn: null, createdDateTime: ago(5) })], [], [{ id: 'r', principalId: 'c', principalName: '', principalType: 'user', roleId: 'x', roleName: 'Reader', scope: '/' }]);
    expect(o.rows[0]!.name).toBe('fab.example'); expect(o.rows[0]!.look).toEqual(['1 invitation not accepted, but with an admin role. Whoever opens it gets the role']);
  });
  it('asks an active owner inside, and never names a team that person does not own', () => {
    const o = ask([person('me'), person('you'), person('gone', { accountEnabled: false }), guest('a', 'fab.example'), guest('b', 'fab.example'), guest('c', 'fab.example')], [team('1', ['me', 'gone', 'a'], ['a', 'b']), team('Secret', ['you'], ['c']), team('3', ['gone'], ['c'])]);
    expect(o.asks.map((a) => a.name)).toEqual(['Name me']); const { message } = o.asks[0]!; expect(message).toContain('- People: Name a, Name b\n- Teams: Team 1\n'); expect(message).not.toMatch(/Secret|Name c|[—!]/);
    expect(row(o, 'fab.example')).toMatchObject({ ask: 'Name me', spaces: ['Team 1', 'Team 3', 'Team Secret'] });
    expect(row(ask([person('gone', { accountEnabled: false }), guest('a', 'fab.example')], [team('1', ['gone'], ['a'])]), 'fab.example').ask).toBeNull();
  });
  it('says what could not be read', () => {
    const d = make([guest('a', 'fab.example')]); d.groups = { ...d.groups, status: 'forbidden', data: null }; const o = outsideCompanies(d, now, 90)!; expect(o.gaps.join()).toContain('who to ask'); expect(o.asks).toEqual([]);
    d.users = { ...d.users, status: 'forbidden', data: null }; expect(outsideCompanies(d, now, 90)).toBeNull();
  });
});
