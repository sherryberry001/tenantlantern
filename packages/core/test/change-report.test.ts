import { describe, expect, it } from 'vitest';
import { type Block, changeReport, type ChangeReportInput, type ReportedChange, reportDays } from '../src/index';

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T09:00:00.000Z`;
const change = (x: Partial<ReportedChange> = {}): ReportedChange => ({ seenAt: day(20), priority: 'high', what: 'Role given', who: 'Tess Lindgren', detail: 'Global Administrator', byName: 'Jonah Adeyemi', byAt: day(19), logRead: true, answer: null, answeredBy: null, answeredAt: null, note: '', still: true, ...x });
const make = (changes: ReportedChange[], x: Partial<ChangeReportInput> = {}) => changeReport({ days: 90, end: day(20), cut: false, changes, assessments: [{ at: day(10), previous: day(1), gaps: [] }, { at: day(20), previous: day(10), gaps: [] }], ...x });
const table = (r: { blocks: Block[] }, heading: string) => { const i = r.blocks.findIndex((b) => b.type === 'heading' && b.text === heading), t = i < 0 ? undefined : r.blocks.slice(i + 1).find((b) => b.type === 'table'); return t?.type === 'table' ? t.rows : null; };

describe('the change report', () => {
  it('puts each change where it belongs', () => {
    const answered = { answeredBy: 'Mira Sandoval', answeredAt: day(21) }, r = make([change(), change({ who: 'A', answer: 'look', ...answered, note: 'CASE-1' }), change({ who: 'B', answer: 'expected', ...answered }), change({ who: 'C', answer: 'settled', ...answered }), change({ who: 'D', answer: 'settled', ...answered, still: false }), change({ who: 'E', priority: 'medium', byName: null, byAt: null }), change({ who: 'F', what: 'Member joined', priority: 'low' }), change({ who: 'G', what: 'Member joined', priority: 'low', byName: null, logRead: false })]);
    const who = (h: string) => table(r, h)?.map((x) => x[0]!.split(': ')[1]);
    expect(who('Nobody has said if these were meant')).toEqual(['Tess Lindgren']); expect(who('Being looked into')).toEqual(['A']); expect(who('Answered')).toEqual(['B', 'C', 'D']); expect(who('Marked as put right, but still there')).toEqual(['C']); expect(who('Medium priority')).toEqual(['E']);
    expect(table(r, 'Being looked into')![0]!.at(-1)).toBe('Being looked into. Mira Sandoval, 2026-12-21. CASE-1'); expect(table(r, 'Medium priority')![0]![2]).toBe('Not in the log'); expect(table(r, 'Low priority, by kind')).toEqual([['Member joined', '2']]); expect(table(r, 'Who made the changes')).toEqual([['Jonah Adeyemi', '6', '5'], ['Nobody named', '2', '0']]);
    expect(r.summary).toEqual(['Between 1 December 2026 and 20 December 2026, Lantern made 2 comparisons and found 8 changes.', '5 changes had high priority. 1 has no answer, and 1 is being looked into.', '1 change is marked as put right but still there.']);
    expect(JSON.stringify(r)).not.toMatch(/[—!]|undefined|null/);
  });
  it('says no changes only when everything was compared', () => {
    expect(make([]).summary).toEqual([expect.stringMatching(/2 comparisons and found no changes\.$/)]);
    const gap = make([], { assessments: [{ at: day(10), previous: day(1), gaps: ['Roles could not be compared.'] }] }); expect(gap.summary[0]).toContain('no changes in the data that could be compared'); expect(gap.limits.join()).toContain('At least once: Roles could not be compared.');
    const blind = make([], { assessments: [{ at: day(10), previous: day(1), gaps: null }, { at: day(20), previous: day(10), gaps: [] }] }); expect(blind.summary[0]).toContain('Between 10 December 2026'); expect(blind.summary.join()).toContain('1 assessment in the period may not have been compared');
    for (const assessments of [[], [{ at: day(10), previous: null, gaps: null }], [{ at: day(10), previous: day(1), gaps: null }]]) { const r = make([], { assessments }); expect(r.summary.join()).toContain('cannot say what changed'); expect(r.blocks).toEqual([]); }
  });
  it('says so when the first comparison starts before the period', () => { expect(make([], { days: 10 }).limits.join()).toContain('starts on 1 December 2026, before the period'); expect(make([]).limits.join()).not.toContain('before the period'); });
  it('says so when the lists are cut', () => {
    const r = make(Array.from({ length: 250 }, () => change()), { cut: true }); expect(table(r, 'Nobody has said if these were meant')).toHaveLength(200); expect(JSON.stringify(r.blocks)).toContain('And 50 more'); expect(r.limits.join()).toContain('more changes than one report can hold');
  });
  it('only accepts known periods', () => expect(['30', '365', '7', null, '90 or 1=1'].map(reportDays)).toEqual([30, 365, 90, 90, 90]));
});
