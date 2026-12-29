import { describe, expect, it } from 'vitest';
import { attention, CONTROLS, type ControlResult, fleetBriefing, type FleetTenant, type ResultStatus, sharedProblems } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), res = (s: Record<string, ResultStatus>): ControlResult[] => CONTROLS.map((c) => ({ controlId: c.id, status: s[c.id] ?? 'PASS', summary: `Result ${c.id}`, evidence: [], affected: [], assessedAt: '' }));
const before = (s: Record<string, ResultStatus>) => ({ at: new Date('2026-12-22T09:00:00Z'), results: res(s), score: 90, coverage: 100 });
const t = (s: Record<string, ResultStatus> = {}, x: Partial<FleetTenant> = {}): FleetTenant => ({ id: 'a', name: 'A', assessedAt: now, failed: false, every: 7, results: res(s), before: before({}), score: 90, coverage: 100, work: [], lateReviews: 0, stops: [], ...x });
const work = (controlId: string, status: string, x: object = {}) => ({ controlId, status, assignee: null, dueDate: null, acceptedUntil: null, ...x }), says = (x: FleetTenant) => attention(x, now).map((r) => r.text);
const critical = CONTROLS.filter((c) => c.severity === 'critical').map((c) => c.id), low = CONTROLS.find((c) => c.severity === 'low')!;

describe('several tenants', () => {
  it('says nothing about a tenant where nothing stands out', () => expect(attention(t(), now)).toEqual([]));
  it('puts a failed run first, and never treats a tenant without data as fine', () => {
    expect(says(t({}, { failed: true, assessedAt: null }))).toEqual(['The latest assessment failed']); expect(says(t({}, { assessedAt: null, results: [], before: null }))).toEqual(['Never assessed']);
    expect(says(t({ [critical[0]!]: 'FAIL' }, { failed: true }))[0]).toBe('The latest assessment failed');
  });
  it('tells a new problem from an old one, and names each problem once', () => {
    const id = critical[0]!, title = `Result ${id}`;
    expect(says(t({ [id]: 'FAIL' }))).toEqual([`Worse since 22 December: ${title}`]); expect(says(t({ [id]: 'FAIL' }, { before: before({ [id]: 'FAIL' }) }))).toEqual([`Critical: ${title}`]); expect(says(t({ [id]: 'FAIL' }, { before: before({ [id]: 'UNKNOWN' }) }))).toEqual([`Critical: ${title}`]);
    expect(attention(t({ [low.id]: 'FAIL' }), now)[0]).toMatchObject({ tone: 'medium', weight: 61 }); expect(says(t({ [low.id]: 'FAIL' }, { before: null }))).toEqual([]);
  });
  it('puts the tenant with more critical findings first', () => { const w = (k: number) => attention(t(Object.fromEntries(critical.slice(0, k).map((id) => [id, 'FAIL' as const])), { before: null }), now)[0]!; expect(w(3).weight).toBeGreaterThan(w(1).weight); expect(w(3).text).toContain('And 1 more.'); });
  it('leaves out what is accepted, until the date has passed', () => {
    const id = critical[0]!, s = { [id]: 'FAIL' as const }; expect(says(t(s, { work: [work(id, 'risk_accepted', { acceptedUntil: '2027-01-31' })] }))).toEqual([]); expect(says(t(s, { work: [work(id, 'false_positive')] }))).toEqual([]); expect(says(t(s, { work: [work(id, 'risk_accepted', { acceptedUntil: '2026-12-01' })] }))).toHaveLength(1);
  });
  it('notices lost data, late work and old assessments', () => {
    expect(says(t({ [low.id]: 'UNKNOWN' }))).toEqual(['1 check could be read on 22 December, but not now']); expect(says(t({}, { coverage: 60 }))[0]).toContain('Only 60%');
    expect(says(t({}, { work: [work(low.id, 'in_progress', { dueDate: '2026-12-01' }), work(critical[0]!, 'resolved', { dueDate: '2026-12-01' })], lateReviews: 2 }))).toEqual(['1 task is late', '2 access reviews are late']);
    const old = (days: number, every: number | null) => says(t({}, { every, assessedAt: new Date(now.getTime() - days * 86_400_000) })); expect(old(9, 7)).toEqual([]); expect(old(12, 7)).toEqual(['Not assessed for 12 days']); expect(old(12, null)).toEqual(['No schedule']); expect(old(40, null)).toEqual(['Not assessed for 40 days', 'No schedule']);
  });
  it('finds the same problem in several tenants, and counts only where it could be checked', () => {
    const [a, b] = critical as [string, string], list = [t({ [a]: 'FAIL', [b]: 'FAIL' }), t({ [a]: 'WARNING', [b]: 'UNKNOWN' }, { id: 'b', name: 'B' }), t({ [a]: 'UNKNOWN' }, { id: 'c', name: 'C' })], x = sharedProblems(list, now);
    expect(x.map((p) => p.controlId)).toEqual([a]); expect(x[0]).toMatchObject({ checked: 2 }); expect(x[0]!.tenants.map((y) => y.name)).toEqual(['A', 'B']);
    expect(sharedProblems([list[0]!, { ...list[1]!, work: [work(a, 'false_positive')] }], now)).toEqual([]);
  });
  it('brings up a credential that runs out, the next one first', () => {
    expect(says(t({}, { stops: [{ title: 'Later', days: 20 }, { title: 'Payroll', days: 3 }, { title: 'Old', days: -9 }] }))).toEqual(['Payroll: a credential runs out in 3 days, and there is no newer one. 2 more applications like it']);
    expect(says(t({}, { stops: [{ title: 'Old', days: -9 }] }))).toEqual(['Old: the credential ran out 9 days ago, and there is no newer one']); expect(attention(t({}, { stops: [{ title: 'P', days: 3 }] }), now)[0]!.tone).toBe('critical'); expect(attention(t({}, { stops: [{ title: 'P', days: 20 }] }), now)[0]!.tone).toBe('medium'); expect(says(t({}, { stops: null }))).toEqual([]);
  });
  it('writes one briefing for all of them, the one that needs someone first', () => {
    const id = critical[0]!, b = fleetBriefing([t({}, { name: 'Calm', every: null }), t({ [id]: 'FAIL' }, { id: 'b', name: 'Busy', score: 70, coverage: 90 }), t({}, { id: 'c', name: 'Better', before: { ...before({ [id]: 'FAIL' }), score: 60 }, stops: null })], now), [busy, calm, better] = b.lines;
    expect(b.lines.map((l) => l.name)).toEqual(['Busy', 'Calm', 'Better']); expect(b.headline).toBe('1 of 3 tenants needs someone.'); expect(busy).toMatchObject({ needs: true, was: 90, uneven: true, next: { controlId: id } }); expect(calm).toMatchObject({ needs: false, uneven: false, next: null }); expect(better!.better).toHaveLength(1); expect(b.unseen).toEqual(['Better']);
    expect(b.text).toContain('Busy: 70 of 100, was 90 on 22 December (not the same checks could be read)'); expect(b.text).toContain('Calm: 90 of 100, same as on 22 December'); expect(b.text).toContain('Applications could not be read in Better');
  });
  it('never lets many small things outweigh a serious one', () => {
    const many = t({ [critical[0]!]: 'FAIL' }, { name: 'Many', before: null, every: null, coverage: 60, lateReviews: 3, stops: [{ title: 'P', days: 20 }], work: [work(low.id, 'in_progress', { dueDate: '2026-12-01' })] }), serious = t(Object.fromEntries(critical.slice(0, 2).map((id) => [id, 'FAIL' as const])), { name: 'Serious', before: null });
    expect(fleetBriefing([many, serious], now).lines.map((l) => l.name)).toEqual(['Serious', 'Many']);
  });
  it('does not call a tenant without an assessment fine', () => { const b = fleetBriefing([t({}, { assessedAt: null, results: [], before: null, score: null, stops: null })], now); expect(b.headline).toBe('1 of 1 tenant needs someone.'); expect(b.text).toContain('A: no score\n- Never assessed'); expect(b.unseen).toEqual([]); expect(fleetBriefing([], now).headline).toBe('There are no tenants yet.'); });
});
