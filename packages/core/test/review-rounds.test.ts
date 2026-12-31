import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { againOn, askedAlready, carryOver, comingUp, NOT_LISTED, ownerReview, readSheet, reviewMessage, reviewOverview, type ReviewRecord, reviewStatus, reviewToXlsx, SAID_NO, sinceLast } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), today = '2026-12-29', demo = () => structuredClone(generateDatasets(PROFILES[0]!, now)), d = demo();
const r = reviewOverview(d, now, 90)!.owners.map((o) => ownerReview(d, o.id, now, 90)!).find((x) => (x.spaces[0]?.people.length ?? 0) > 3)!, s = r.spaces[0]!, group = s.id.slice(6), keys = r.spaces.flatMap((x) => x.people.map((p) => `${x.id.slice(6)}/${p.id}`)), key = (i: number) => `${group}/${s.people[i]!.id}`;
const rec = (x: Partial<ReviewRecord>): ReviewRecord => ({ owner: r.owner.id, ownerName: r.owner.name, sentAt: '2026-06-01T09:00:00Z', dueDate: '2026-06-15', answeredAt: '2026-06-10T09:00:00Z', remove: [], keep: 5, unclear: 0, unanswered: 0, ...x });
const state = (x: Partial<ReviewRecord>, months = 6, data = d) => reviewStatus(data, now, rec(x), today, months).state;
const since = (x: typeof r) => x.spaces.flatMap((y) => y.people.filter((p) => p.since).map((p) => [`${y.id.slice(6)}/${p.id}`, p.since]));

describe('review rounds', () => {
  it('counts whole months and stays inside the month', () => {
    expect(againOn('2026-06-10T23:59:00Z', 6)).toBe('2026-12-10'); expect(againOn('2026-08-31T00:00:00Z', 6)).toBe('2027-02-28'); expect(againOn('2027-11-30T00:00:00Z', 3)).toBe('2028-02-29');
  });
  it('is due again only when it is finished, old enough and meant to be repeated', () => {
    expect(state({})).toBe('again'); expect(state({}, 0)).toBe('done'); expect(state({}, 12)).toBe('done'); expect(state({ answeredAt: '2026-06-30T09:00:00Z' })).toBe('done'); expect(state({ answeredAt: '2026-06-29T09:00:00Z' })).toBe('again');
    expect(state({ unanswered: 2 })).toBe('again'); expect(state({ remove: [key(0)] })).toBe('still_there'); expect(state({ answeredAt: null })).toBe('late');
    const x = demo(); x.groups = { ...x.groups, status: 'forbidden', data: null } as never; expect(state({ remove: [key(0)] }, 6, x)).toBe('unchecked');
  });
  it('asks nobody twice', () => {
    const asked = (x: Partial<ReviewRecord>, m?: number) => askedAlready(d, now, [rec(x)], today, m).size;
    expect([asked({}, 6), asked({}), asked({ answeredAt: null }, 6), asked({ remove: [key(0)] }, 6)]).toEqual([0, 1, 1, 1]);
  });
  it('marks who was not on the last list and who the owner said no to', () => {
    expect(sinceLast(r, null)).toBe(r); expect(since(sinceLast(r, { remove: [], listed: keys }))).toEqual([]);
    const x = sinceLast(r, { remove: [key(1)], listed: keys.filter((k) => k !== key(2)) }); expect(since(x)).toEqual(expect.arrayContaining([[key(1), SAID_NO], [key(2), NOT_LISTED]])); expect(since(x)).toHaveLength(2); expect(x.spaces[0]!.people.slice(0, 2).every((p) => p.since)).toBe(true); expect(x.spaces[0]!.toCheck).toBe(s.toCheck);
  });
  it('calls nobody new when there is no list to compare with', () => { expect(since(sinceLast(r, { remove: [key(1)], listed: null }))).toEqual([[key(1), SAID_NO]]); });
  it('says it in the list and in the message, in both languages', () => {
    const x = sinceLast(r, { remove: [key(1)], listed: keys }), sheet = (l: 'en' | 'sv', c: string) => readSheet(reviewToXlsx(x, l), [c])!.map((y) => y[c]).join('\n');
    expect(sheet('en', 'Worth a question')).toContain(SAID_NO); expect(sheet('sv', 'Värt en fråga')).toContain('Svaret var nej förra gången');
    expect(reviewMessage(x, now)).toContain('who was not on the last list'); expect(reviewMessage(x, now, 'sv')).toContain('inte fanns på förra listan'); expect(reviewMessage(r, now)).not.toContain('last list');
  });
  it('takes every no that is not confirmed as gone to the next round', () => {
    const gone = `${group}/nobody`, no = { remove: [key(0), gone] };
    expect(carryOver(d, now, rec(no))).toEqual([key(0)]); expect(carryOver(d, now, rec({ ...no, answeredAt: now.toISOString() }))).toEqual(no.remove);
    const x = demo(); x.groups = { ...x.groups, status: 'error', data: null } as never; expect(carryOver(x, now, rec(no))).toEqual(no.remove);
    const next = reviewStatus(d, now, rec({ answeredAt: null, dueDate: '2027-01-10', remove: [key(0)] }), today, 6); expect(next).toMatchObject({ state: 'waiting', text: 'Waiting for the owner to answer. The latest assessment still has 1 membership the owner said no to last time.' }); expect(next.left).toHaveLength(1);
  });
  it('puts the next round in the calendar, together when they were answered the same day', () => {
    const at = (l: ReviewRecord[], m?: number) => comingUp(d, [], l, now, 365, m).items.filter((i) => i.kind === 'Access review'), a = rec({ answeredAt: '2026-10-01T09:00:00Z' });
    expect(at([a])).toEqual([]); expect(at([a], 6)).toMatchObject([{ date: '2027-04-01', title: `Ask ${r.owner.name} again` }]); expect(at([a, { ...a, owner: 'user:b' }], 6)).toMatchObject([{ title: 'Ask 2 owners again' }]); expect(at([rec({ answeredAt: null })], 6)).toHaveLength(1);
  });
});
