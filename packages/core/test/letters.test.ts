import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { isLang, LANGUAGES, mfaMail, type MfaKey, openLetter, openSpaces, outsideLetter, ownerLetter, ownership, ownerReview, questionsByPerson, questionsLetter, reviewMessage, reviewReminder, roleText, signInMethods } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), KEYS: MfaKey[] = ['register', 'allowed', 'admins', 'phone'];
/** English words that would show that a Swedish text was only half translated. Names of products and columns are left out. */
const ENGLISH = /\b(the|and|you|your|please|teams and|people|with|have|not|this|answer|members|perhaps|more|sign|thank)\b/i;
const plain = (s: string) => s.replace(/"[^"]*"/g, '').replace(/^(To|Bcc|Subject):/gm, '');

describe('letters', () => {
  it('writes every letter in Swedish without English left in it, and without dashes or exclamation marks', () => {
    const outside = [{ name: 'fab.example', kind: 'Company' as const, state: 'Nobody signs in', people: Array.from({ length: 12 }, (_, i) => `P${i}`), teams: ['A'] }, { name: 'gmail.com', kind: 'Private mail' as const, state: 'Waiting', people: ['B'], teams: ['A'] }, { name: 'Not known', kind: 'Other' as const, state: 'In use', people: ['C'], teams: ['A'] }];
    const all = [ownerLetter('sv', 'Åsa', [{ name: 'A', suggested: ['X', 'Y', 'Z'] }]), ownerLetter('sv', 'Åsa', [{ name: 'A', suggested: [] }, { name: 'B', suggested: ['X'] }]), openLetter('sv', 'Åsa', ['A']), openLetter('sv', 'Åsa', ['A', 'B']), outsideLetter('sv', 'Åsa', outside, 90), roleText('sv', ['X']), roleText('sv', ['X', 'Y']), ...KEYS.map((k) => mfaMail('sv', k, ['a@x.example'])), questionsLetter('sv', { name: 'Åsa', email: 'a@x.example' }, [{ key: 'role', body: 'x' }, { key: 'phone', body: 'x' }]), reviewReminder({ ownerName: 'Åsa', sentAt: '2026-12-01', dueDate: '2026-12-15' }, 'sv')];
    for (const t of all) { expect(plain(t)).not.toMatch(ENGLISH); expect(t).not.toMatch(/[—!]|undefined/); }
    expect(all[0]).toContain('- A. Kanske X, Y eller Z'); expect(all[4]).toContain('och 2 till'); expect(all[4]).toContain('Ingen där har loggat in på 90 dagar'); expect(all[11]).toContain('1. DIN ADMINISTRATÖRSROLL'); expect(all[11]).toContain('Subject: 2 frågor om Microsoft 365'); expect(all[12]).toContain('Den 1 december skickade jag'); expect(all[12]).toContain('den 15 december');
  });
  it('asks the same people in both languages', () => { for (const p of PROFILES) { const d = generateDatasets(p, now), en = questionsByPerson(d, now, 90), sv = questionsByPerson(d, now, 90, 'sv'); expect(sv.people.map((x) => [x.id, x.questions])).toEqual(en.people.map((x) => [x.id, x.questions])); expect(sv.groups.map((g) => g.people)).toEqual(en.groups.map((g) => g.people)); for (const x of sv.people) { expect(x.message).toContain(`Hej ${x.name},`); expect(x.message.match(/^Hej/gm)).toHaveLength(1); expect(x.message).not.toMatch(/^Hi /m); } } });
  it('follows the language in every view, and is English when nothing is chosen', () => {
    const d = generateDatasets(PROFILES[0]!, now), o = ownership(d, now, 90)!.alone[0]!; expect(o.message).toMatch(/^Hi /); expect(ownership(d, now, 90, 'sv')!.alone[0]!.message).toMatch(/^Hej /); expect(openSpaces(d, now, 90, 'sv')!.asks[0]!.message).toContain('offentlig'); expect(signInMethods(d, now, 90, 'sv')!.asks[0]!.message).toContain('Hej,\n');
    const r = ownerReview(d, `user:${d.groups.data!.find((g) => g.ownerIds!.length)!.ownerIds![0]!}`, now, 90)!; expect(reviewMessage(r, now, 'sv')).toContain('30 december 2026'); expect(reviewMessage(r, now)).toContain('30 December 2026');
  });
  it('knows its languages', () => { expect(Object.keys(LANGUAGES)).toEqual(['en', 'sv']); expect([isLang('sv'), isLang('toString'), isLang('de'), isLang(null)]).toEqual([true, false, false, false]); });
  it('keeps a dollar sign in a name', () => expect(ownerLetter('en', 'A', [{ name: 'T', suggested: ['X', '$1 $&'] }])).toContain('Perhaps X or $1 $&'));
});
