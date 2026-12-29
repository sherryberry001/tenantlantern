import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { ownerReview, reviewOverview, type ReviewRecord, reviewReminder, reviewScript, reviewStatus } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), demo = () => structuredClone(generateDatasets(PROFILES[0]!, now));
const d = demo(), r = reviewOverview(d, now, 90)!.owners.map((o) => ownerReview(d, o.id, now, 90)!).find((x) => (x.spaces[0]?.people.length ?? 0) > 3)!, s = r.spaces[0]!, group = s.id.slice(6), key = (i: number) => `${group}/${s.people[i]!.id}`;
const rec = (x: Partial<ReviewRecord>): ReviewRecord => ({ owner: r.owner.id, ownerName: r.owner.name, sentAt: '2026-12-01T09:00:00Z', dueDate: '2026-12-15', answeredAt: null, remove: [], keep: 0, unclear: 0, unanswered: 0, ...x });
const ask = (x: Partial<ReviewRecord> | null, data = d, at = now) => reviewStatus(data, at, x && rec(x), '2026-12-29'), answered = { answeredAt: '2026-12-10T09:00:00Z' };
/** The access is gone in the data, as after the script and a new assessment. */
const without = (...keys: string[]) => { const x = demo(); for (const k of keys) { const [g, u] = k.split('/'), t = x.groups.data!.find((y) => y.id === g)!; t.memberIds = t.memberIds!.filter((y) => y !== u); t.ownerIds = t.ownerIds!.filter((y) => y !== u); } return x; };

describe('review status', () => {
  it('follows the list until there is an answer', () => {
    expect(ask(null).state).toBe('not_sent'); expect(ask({ sentAt: null }).state).toBe('not_sent'); expect(ask({}).state).toBe('late');
    expect(ask({ dueDate: '2026-12-29' }).state).toBe('waiting'); expect(ask({ dueDate: null }).state).toBe('waiting');
  });
  it('does not trust an answer until a later assessment shows that the access is gone', () => {
    const x = { ...answered, remove: [key(0), key(1)], keep: 3 };
    expect(ask({ ...x, answeredAt: now.toISOString() })).toMatchObject({ state: 'to_remove', left: [], gone: 0 });
    expect(ask(x)).toMatchObject({ state: 'still_there', gone: 0 }); expect(ask(x).left.map((l) => l.key)).toEqual([key(0), key(1)]); expect(ask(x).left[0]).toMatchObject({ person: s.people[0]!.name, space: s.name });
    expect(ask(x, without(key(0)))).toMatchObject({ state: 'still_there', gone: 1, text: '1 of 2 removals confirmed in the latest assessment. 1 membership is still there.' }); expect(ask(x, without(key(0), key(1)))).toMatchObject({ state: 'done', gone: 2, left: [] });
  });
  it('sees an owner who stopped being a member but still owns the team', () => {
    const x = without(key(0)); x.groups.data!.find((g) => g.id === group)!.ownerIds!.push(key(0).split('/')[1]!); expect(ask({ ...answered, remove: [key(0)] }, x).state).toBe('still_there');
  });
  it('never counts missing data as gone', () => {
    const x = { ...answered, remove: [key(0)] };
    for (const status of ['forbidden', 'error', 'unlicensed'] as const) { const y = demo(); y.groups = { ...y.groups, status, data: null } as never; expect(ask(x, y), status).toMatchObject({ state: 'unchecked', gone: 0, unknown: 1 }); }
    const y = without(key(0)); delete y.groups.data!.find((g) => g.id === group)!.ownerIds; expect(ask(x, y).state).toBe('unchecked');
    const z = demo(); z.groups.data = z.groups.data!.filter((g) => g.id !== group); expect(ask(x, z).state).toBe('done'); z.groups.status = 'partial'; expect(ask(x, z).state).toBe('unchecked');
  });
  it('is not done while someone has no clear answer', () => {
    expect(ask({ ...answered, keep: 5 }).state).toBe('done'); expect(ask({ ...answered, keep: 5, unclear: 1 })).toMatchObject({ state: 'incomplete' }); expect(ask({ ...answered, keep: 5, unanswered: 2 }).text).toContain('2 people have no clear answer.');
    expect(ask({ ...answered, remove: [key(0)], unanswered: 1 }, without(key(0))).state).toBe('incomplete');
  });
  it('gives the script again, only for what is left', () => {
    const x = rec({ ...answered, remove: [key(0), key(1)] }), id = (i: number) => key(i).split('/')[1]!; expect(reviewScript(d, x)).toContain(id(0)); const t = reviewScript(without(key(0)), x)!; expect(t).not.toContain(id(0)); expect(t).toContain(id(1)); expect(reviewScript(without(key(0), key(1)), x)).toBeNull();
  });
  it('writes a reminder with both dates', () => { const t = reviewReminder(rec({})); expect(t).toContain(`Hi ${r.owner.name}`); expect(t).toContain('On 1 December I sent'); expect(t).toContain('due on 15 December'); });
});
