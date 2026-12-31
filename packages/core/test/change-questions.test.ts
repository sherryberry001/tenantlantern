import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessChanges, type AskedChange, changeLetter, changeLine, changeQuestions, sharingSettings, userSettings } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), d = generateDatasets(PROFILES[0]!, now), member = d.users.data!.find((u) => u.accountEnabled && u.userType === 'Member')!, guest = d.users.data!.find((u) => u.userType === 'Guest')!;
const at = '2026-12-24T09:00:00Z', make = (id: number, byIds: string[], x: Partial<AskedChange> = {}): AskedChange => ({ id, what: 'Role given', who: 'Bo', detail: 'Global Administrator', at, byIds, several: false, ...x });
const ENGLISH = /\b(the|and|you|your|was|now|only|with|have|not|this|more|for|without|through|got|policy|setting|changed|everyone)\b/i;

describe('asking who made a change', () => {
  it('gives each person one message with all their changes', () => {
    const q = changeQuestions([make(1, [member.id]), make(2, [member.id, guest.id], { who: 'Cia', several: true }), make(3, []), make(4, ['gone'])], d)!;
    expect(q.nobody).toBe(2); expect(q.people.map((p) => [p.id, p.changes])).toEqual([[member.id, [1, 2]], [guest.id, [2]]]);
    expect(q.people[0]!.message).toContain(`To: ${member.userPrincipalName}\nSubject: Did you make these changes?`); expect(q.people[0]!.message).toContain('- 24 December: Bo got the role Global Administrator'); expect(q.people[0]!.message).toContain('may have made these changes'); expect(q.people[0]!.message).toContain('Cia got the role Global Administrator (the log names several people)');
  });
  it('gives no address for a guest, and tells when the account is off', () => {
    const g = changeQuestions([make(1, [guest.id])], d)!.people[0]!; expect(g.email).toBeNull(); expect(g.message).not.toContain('To:');
    const off = d.users.data!.find((u) => !u.accountEnabled && u.userType === 'Member')!; expect(changeQuestions([make(1, [off.id])], d)!.people[0]!.off).toBe(true);
  });
  it('says nothing when accounts were not read', () => expect(changeQuestions([make(1, [member.id])], { ...d, users: { ...d.users, status: 'forbidden', data: null } })).toBeNull());
  it('has a Swedish sentence for every change with high priority', () => {
    const settings = [...userSettings(d.authorizationPolicy.data!), ...sharingSettings(d.sharepointSettings.data!)].map((s) => s.name);
    const rows = [['Role given', 'X', 'Roll, for a part of the tenant'], ['Opened to everyone', 'X', 'Was private. 3 members'], ['New application with access', 'X', 'For all users: Mail.Read, A, B, C and 2 more'], ['Application got more access', 'X', 'Without a signed-in user: Mail.Read'], ['New application credential', 'X', 'secret, valid to 2027-01-01'], ['Policy no longer enforced', 'X', 'From on to off'], ['Policy removed', 'X', 'Was on'], ['New exception in a policy', 'X', 'Bo, an account without a known name, through G'], ['New exception in a policy', 'X', 'a group without a known name'], ['Policy settings changed', 'X', 'Was: Asks for MFA.'], ['No longer has MFA', 'X', 'Has an administrator role'], ...[...settings, 'Security defaults'].map((s) => ['Tenant setting changed', s, 'Was: On. Now: Off.'])] as [string, string, string][];
    const known = new Set(rows.map((r) => r[0])); for (const p of PROFILES) for (const c of accessChanges(generateDatasets(p, new Date(now.getTime() - 30 * 86_400_000), 5), generateDatasets(p, now)).changes) if (c.priority === 'high') expect(known).toContain(c.what);
    for (const [what, who, detail] of rows) { const s = changeLetter('sv', { name: 'Åsa', email: 'a@x.example' }, [{ what, who, detail, at, several: false }]); expect(s.replace(/^(To|Subject):|\(security defaults\)/gm, ''), what + who).not.toMatch(ENGLISH); expect(s).not.toMatch(/[—!]|undefined/); expect(changeLine('en', { what, who, detail })).not.toMatch(/\.$|undefined/); }
    expect(changeLine('sv', { what: 'New application with access', who: 'X', detail: 'For all users: A, B, C, D and 2 more' })).toBe('Appen X fick de här behörigheterna för alla användare: A, B, C, D och 2 till');
  });
});
