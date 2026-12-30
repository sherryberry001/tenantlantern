import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type AccountKind, type Datasets, questionsByPerson, signInMethods, withKinds } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString(), GA = '62e90394-69f5-4237-9190-012177145e10', EX = '29232cdf-9323-42fd-ade2-1d097af3e4de';
const person = (id: string) => ({ id, displayName: `Name ${id}`, userPrincipalName: `${id}@x.example`, userType: 'Member', accountEnabled: true, createdDateTime: ago(900), onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: ago(1) });
const method = (id: string, methods: string[]) => ({ id, userPrincipalName: '', isAdmin: false, isMfaRegistered: methods.length > 0, isMfaCapable: methods.length > 0, isPasswordlessCapable: false, methods });
const role = (id: string, roleId: string, roleName: string) => ({ id: `${id}${roleName}`, principalId: id, principalName: '', principalType: 'user', roleId, roleName, scope: '/' });
const team = (id: string, ownerIds: string[], visibility = 'Private') => ({ id, displayName: `Team ${id}`, visibility, ownerCount: ownerIds.length, memberCount: 2, guestIds: [], ownerIds, memberIds: ownerIds, sensitivityLabel: null, isTeam: true });
function make(have: Record<string, string[]>, x: { groups?: object[]; roles?: object[]; kinds?: Record<string, AccountKind> } = {}): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)) as unknown as Record<string, object>;
  for (const [k, data] of Object.entries({ users: Object.keys(have).map(person), mfaRegistration: Object.entries(have).map(([id, m]) => method(id, m)), groups: x.groups ?? [], roleAssignments: x.roles ?? [], caPolicies: [], siteSharing: [], siteUsage: [] })) d[k] = { ...d[k], status: 'ok', data };
  return withKinds(d as unknown as Datasets, x.kinds);
}
const ask = (...p: Parameters<typeof make>) => questionsByPerson(make(...p), now, 90), keys = (q: ReturnType<typeof ask>) => Object.fromEntries(q.people.map((p) => [p.id, p.questions.map((x) => x.key)]));

describe('who to ask', () => {
  it('puts every question to one person in one message, how they sign in first', () => {
    const q = ask({ a: [], b: ['microsoftAuthenticatorPush'], c: [], d: [] }, { groups: [team('1', ['a'], 'Public'), team('2', ['b', 'a'])] }); expect(keys(q)).toEqual({ a: ['register', 'open', 'owners'] }); expect(q.instead).toBe(3);
    const { message } = q.people[0]!; expect(message).toMatch(/^To: a@x\.example\nSubject: 3 questions about Microsoft 365\n\nHi Name a,\n/); expect(message.match(/^Hi/gm)).toHaveLength(1); for (const h of ['1. ADD A SECOND STEP', '2. TEAMS THAT EVERYONE CAN OPEN', '3. SHARE THE OWNERSHIP', '- Team 1']) expect(message).toContain(h); expect(message).not.toMatch(/[—!]|undefined|Bcc/);
  });
  it('leaves people with a message of their own out of the group message', () => {
    const d = [{ a: [], c: [], d: [] }, { groups: [team('1', ['a'], 'Public')] }] as const, q = ask(...(d as unknown as Parameters<typeof make>)); expect(q.groups).toHaveLength(1); expect(q.groups[0]).toMatchObject({ key: 'register', people: 2 });
    expect(q.groups[0]!.message.split('\n')[0]).toBe('Bcc: c@x.example; d@x.example'); expect(signInMethods(make(...(d as unknown as Parameters<typeof make>)), now, 90)!.asks[0]!.people).toHaveLength(3);
  });
  it('asks a Global Administrator who also has a smaller role', () => {
    const q = ask({ a: ['fido2SecurityKey'] }, { roles: [role('a', GA, 'Global Administrator'), role('a', EX, 'Exchange Administrator')] }); expect(keys(q)).toEqual({ a: ['role'] }); expect(q.people[0]!.message).toContain('1 smaller role: Exchange Administrator. Do you still need to be Global Administrator, or is the smaller one enough?'); expect(q.people[0]!.message).toContain('Subject: A question about');
  });
  it('does not write to accounts that are not people', () => expect(ask({ a: [] }, { groups: [team('1', ['a'], 'Public')], kinds: { a: 'service' } })).toMatchObject({ people: [], groups: [], instead: 0 }));
  it('has no questions when nothing could be read', () => { const d = make({ a: [] }) as unknown as Record<string, object>; for (const k of Object.keys(d)) d[k] = { ...d[k], status: 'forbidden', data: null }; expect(questionsByPerson(d as unknown as Datasets, now, 90)).toEqual({ people: [], groups: [], all: '', instead: 0 }); });
  it('counts right in the demo, and asks nobody twice', () => { for (const p of PROFILES) { const q = questionsByPerson(generateDatasets(p, now), now, 90); expect(q.instead).toBe(q.people.reduce((t, x) => t + x.questions.length, 0)); for (const x of q.people) { expect(q.groups.some((g) => g.message.includes(x.email))).toBe(false); expect(q.all).toContain(x.message.trim()); } } });
});
