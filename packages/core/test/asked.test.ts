import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Asked, askStatus, questionsByPerson, sortAsked } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString(), asked = (at: number, items: string[], answered?: number): Asked => ({ name: 'A', at: ago(at), items, ...(answered === undefined ? {} : { answeredAt: ago(answered) }) });

describe('who has been asked', () => {
  it('goes from asked to answered, and comes back only for something new', () => {
    expect(askStatus(['open:1'], undefined, now).state).toBe('Not asked');
    expect(askStatus(['open:1', 'open:2'], asked(3, ['open:1']), now)).toEqual({ state: 'Waiting', days: 3, fresh: 1 });
    expect(askStatus(['open:1'], asked(14, ['open:1']), now)).toEqual({ state: 'No answer yet', days: 14, fresh: 0 });
    expect(askStatus(['open:1'], asked(40, ['open:1', 'open:2'], 5), now)).toEqual({ state: 'Answered', days: 5, fresh: 0 });
    expect(askStatus(['open:1', 'owners:1'], asked(40, ['open:1'], 5), now)).toEqual({ state: 'Something new', days: 5, fresh: 1 });
    expect(askStatus([], { ...asked(0, []), at: ago(-1) }, now).days).toBe(0);
  });
  it('puts those who need something from you first, and lists people without questions apart', () => {
    const d = generateDatasets(PROFILES[0]!, now), q = questionsByPerson(d, now, 90), [a, b, c, e] = q.people, s = sortAsked(q, { [a!.id]: asked(2, a!.items), [b!.id]: asked(20, b!.items), [c!.id]: asked(9, c!.items, 1), [e!.id]: asked(9, [], 1), 'gone-id': asked(9, ['x:1']), 'group:register': asked(1, []) }, now);
    expect(s.open.slice(0, 2).map((p) => p.id)).toEqual([b!.id, e!.id]); expect(s.open.at(-1)!.id).toBe(a!.id); expect(s.answered.map((p) => p.id)).toEqual([c!.id]); expect(s.gone).toEqual([{ id: 'gone-id', name: 'A', answered: false }]); expect(s.open.length + s.answered.length).toBe(q.people.length);
  });
  it('writes a reminder only to those who are late', () => {
    const d = generateDatasets(PROFILES[0]!, now), id = questionsByPerson(d, now, 90).people[0]!.id;
    for (const [lang, subject, text] of [['en', 'Subject: Reminder: ', 'On 10 December I sent you some questions'], ['sv', 'Subject: Påminnelse: ', 'Den 10 december skickade jag några frågor']] as const) { const q = questionsByPerson(d, now, 90, lang, { [id]: ago(20) }), m = q.people.find((p) => p.id === id)!.message; expect(m).toContain(subject); expect(m).toContain(text); expect(m).not.toMatch(/[—!]/); expect(q.people.filter((p) => p.message.includes(subject))).toHaveLength(1); }
  });
  it('gives each thing its own name, so that a new team is seen as new', () => { for (const p of PROFILES) for (const x of questionsByPerson(generateDatasets(p, now), now, 90).people) { expect(new Set(x.items).size).toBe(x.items.length); expect(x.items.length).toBeGreaterThanOrEqual(x.questions.length); } });
});
