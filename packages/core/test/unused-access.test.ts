import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, unusedAccess } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), DAYS = 90, GA = '62e90394-69f5-4237-9190-012177145e10';
const guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const account = (i: number, x: object = {}) => ({ id: guid(i), displayName: `P${i}`, userPrincipalName: `p${i}@example.com`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: now.toISOString(), ...x });
const group = (i: number, ownerIds: number[], memberIds: number[], x: object = {}) => ({ id: guid(i), displayName: `G${i}`, visibility: 'Private', ownerCount: ownerIds.length, memberCount: memberIds.length, guestIds: [], ownerIds: ownerIds.map(guid), memberIds: memberIds.map(guid), sensitivityLabel: null, isTeam: true, ...x });
const role = (i: number, roleId: string, roleName: string) => ({ id: `r${i}${roleId}`, principalId: guid(i), principalName: `P${i}`, principalType: 'user', roleId, roleName, scope: '/' });
function make(users: object[], groups: object[], roles: object[] = []): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)), set = (k: 'users' | 'groups' | 'roleAssignments', data: object[]) => { d[k] = { ...d[k], status: 'ok', data } as never; };
  set('users', users); set('groups', groups); set('roleAssignments', roles); return d;
}
const ask = (d: Datasets) => unusedAccess(d, now, DAYS)!, row = (d: Datasets, i: number) => ask(d).accounts.find((a) => a.id.endsWith(guid(i)));
const OLD = '2026-01-01T00:00:00Z', guest = { userType: 'Guest', externalUserState: 'Accepted' };

describe('unused access', () => {
  it('lists the accounts that cannot or do not use their access, and leaves active and new ones out', () => {
    const d = make([account(1), account(2, { accountEnabled: false }), account(3, { ...guest, lastSignIn: OLD }), account(4, { ...guest, externalUserState: 'PendingAcceptance', lastSignIn: null }), account(5, { ...guest, externalUserState: 'PendingAcceptance', lastSignIn: null, createdDateTime: '2026-12-20T00:00:00Z' }), account(6, { lastSignIn: null, createdDateTime: '2026-12-20T00:00:00Z' }), account(7, { accountEnabled: false })], [group(20, [1], [1, 2, 3, 4, 5, 6])]);
    expect(ask(d).accounts.map((a) => [a.name, a.reason])).toEqual([['P2', 'Turned off'], ['P3', 'Not signed in'], ['P4', 'Never accepted']]);
    expect(row(d, 3)!.detail).toBe('362 days ago'); expect(ask(d).start).toMatchObject({ accounts: 3, memberships: 3 });
  });
  it('keeps everything with a question out of the script', () => {
    const d = make([account(1), account(2, { accountEnabled: false }), account(3, { lastSignIn: OLD }), account(4, { lastSignIn: null }), account(5, { lastSignIn: OLD }), account(6, { accountEnabled: false }), account(7, { ...guest, lastSignIn: OLD })], [group(20, [1, 6], [1, 3, 4, 5, 6, 7]), group(21, [2], [1, 2])], [role(5, GA, 'Global Administrator'), role(6, 'x', 'Helpdesk Administrator')]);
    expect(row(d, 2)!.first[0]).toContain('No other active owner of G21'); expect(row(d, 3)!.first[0]).toContain('on leave'); expect(row(d, 4)!.first[0]).toContain('shared mailbox'); expect(row(d, 5)!.first[0]).toContain('emergency account'); expect(row(d, 6)!.first[0]).toContain('Remove the roles too');
    const { script } = ask(d).start!; expect(script).toContain(guid(7)); for (const i of [1, 2, 3, 4, 5, 6]) expect(script).not.toContain(guid(i)); expect(script).toContain('-WhatIf');
  });
  it('does not mistake an outside admin for an emergency account, or years of silence for leave', () => {
    const d = make([account(1, { ...guest, externalUserState: 'PendingAcceptance', lastSignIn: null }), account(2, { lastSignIn: '2023-01-01T00:00:00Z' })], [group(20, [], [2])], [role(1, GA, 'Global Administrator')]);
    expect(row(d, 1)!.first).toEqual(['An outside account with an admin role. Remove the role first']); expect(row(d, 2)!.first).toEqual(['Ask first. Unused for more than a year']); expect(ask(d).start).toBeNull();
  });
  it('calls a team quiet only when everyone in it is known and gone', () => {
    const d = make([account(1), account(2, { accountEnabled: false }), account(3, { lastSignIn: OLD }), account(4, { lastSignIn: undefined })], [group(20, [2], [2, 3]), group(21, [1], [2]), group(22, [2], [99]), group(23, [2], [4]), group(24, [], []), group(25, [2], [2], { memberIds: undefined })]);
    expect(ask(d).quiet).toEqual([{ id: `group:${guid(20)}`, name: 'G20', type: 'Team', people: 2 }]); expect(ask(d).gaps.join()).toContain('G25');
  });
  it('never presents missing data as nothing to clean up', () => {
    const d = make([account(1, { lastSignIn: undefined }), account(2, { accountEnabled: false, lastSignIn: undefined })], [group(20, [1], [2])]); expect(ask(d).gaps[0]).toContain('Sign-in activity could not be read'); expect(ask(d).start).not.toBeNull();
    d.roleAssignments = { ...d.roleAssignments, status: 'forbidden', data: null }; expect(ask(d).gaps.join()).toContain('Admin roles could not be read'); expect(ask(d).start).toBeNull();
    d.groups = { ...d.groups, status: 'error', data: null }; expect(ask(d).gaps.join()).toContain('Teams and groups could not be read');
    d.users = { ...d.users, status: 'forbidden', data: null }; expect(unusedAccess(d, now, DAYS)).toBeNull();
  });
  it('agrees with the raw records in every demo tenant', () => {
    for (const p of PROFILES) { const d = generateDatasets(p, now), u = d.users.data; if (!u) continue; const off = new Set(u.filter((x) => !x.accountEnabled).map((x) => x.id)), held = new Set([...(d.groups.data ?? []).flatMap((g) => [...(g.memberIds ?? []), ...(g.ownerIds ?? [])]), ...(d.roleAssignments.data ?? []).map((r) => r.principalId)]);
      expect(ask(d).accounts.filter((a) => a.reason === 'Turned off').length).toBe([...off].filter((x) => held.has(x) || u.find((y) => y.id === x)!.userType === 'Guest').length); }
  });
});
