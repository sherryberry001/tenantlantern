import { describe, expect, it } from 'vitest';
import { briefing, briefingBaseline, type BriefingInput, CONTROLS, type ControlResult, type ResultStatus } from '../src/index';

const res = (s: Record<string, ResultStatus>): ControlResult[] => CONTROLS.map((c) => ({ controlId: c.id, status: s[c.id] ?? 'PASS', summary: `Result ${c.id}`, evidence: [], affected: [], assessedAt: '' }));
const point = (at: string, s: Record<string, ResultStatus>, coverage = 100) => ({ at: `${at}T09:00:00Z`, score: 70, coverage, results: res(s) });
const ask = (before: Record<string, ResultStatus> | null, now: Record<string, ResultStatus>, x: Partial<BriefingInput> = {}) => briefing({ tenant: 'Example', today: '2026-12-29', now: point('2026-12-29', now), before: before && point('2026-12-22', before), chains: [], work: [], access: { since: '2026-12-22T09:00:00Z', changes: [], gaps: [] }, ...x });
const work = (controlId: string, status: string, x: object = {}) => ({ controlId, status, assignee: null, dueDate: null, acceptedUntil: null, ...x });

describe('briefing', () => {
  it('says plainly if things got better or worse', () => {
    expect(ask(null, {}).headline).toContain('first assessment'); expect(ask({}, {}).headline).toBe('No check has changed for better or worse since 22 December 2026.');
    expect(ask({ 'PA-002': 'FAIL' }, {})).toMatchObject({ tone: 'good', headline: 'Better protected than on 22 December 2026.' }); expect(ask({}, { 'PA-002': 'FAIL' })).toMatchObject({ tone: 'critical', headline: 'Less protected than on 22 December 2026.' });
    expect(ask({ 'PA-002': 'FAIL' }, { 'LI-001': 'FAIL' }).headline).toContain('Better overall'); expect(ask({ 'LI-001': 'FAIL' }, { 'PA-002': 'FAIL' }).headline).toContain('Worse overall'); expect(ask({ 'PA-002': 'FAIL' }, { 'CA-001': 'FAIL' }).headline).toContain('Some things got better');
    expect(ask({ 'PA-002': 'FAIL' }, { 'PA-002': 'WARNING' }).better[0]!.note).toContain('Partly in place');
  });
  it('never calls lost data an improvement, or old news a new problem', () => {
    const lost = ask({ 'PA-002': 'FAIL', 'CA-001': 'FAIL' }, { 'PA-002': 'UNKNOWN', 'CA-001': 'ERROR' }); expect(lost).toMatchObject({ better: [], worse: [], tone: 'muted' }); expect(lost.lost).toHaveLength(2); expect(lost.caveats[0]).toContain('2 checks could not be read this time'); expect(lost.text).toContain('Could not be checked this time:');
    const found = ask({ 'PA-002': 'UNKNOWN' }, { 'PA-002': 'FAIL' }); expect(found.worse).toEqual([]); expect(found.found.map((x) => x.controlId)).toEqual(['PA-002']); expect(ask({ 'PA-002': 'UNKNOWN' }, {}).better).toEqual([]);
    expect(ask({}, {}, { now: point('2026-12-29', {}, 80) }).caveats.join()).toContain('80% of the checks'); expect(ask({}, {}, { access: null }).caveats.join()).toContain('could not be compared');
  });
  it('puts the most serious work first, and leaves out what is settled', () => {
    const now: Record<string, ResultStatus> = { 'LI-001': 'FAIL', 'PA-002': 'FAIL', 'CA-001': 'FAIL', 'CA-002': 'FAIL', 'ID-006': 'FAIL' }, ids = (w: BriefingInput['work']) => ask({}, now, { work: w }).next.map((x) => x.controlId);
    expect(ids([])).toEqual(['CA-001', 'PA-002', 'CA-002']); expect(ids([work('CA-001', 'risk_accepted', { acceptedUntil: '2027-01-31' }), work('PA-002', 'false_positive')])).toEqual(['CA-002', 'ID-006', 'LI-001']); expect(ids([work('CA-001', 'risk_accepted', { acceptedUntil: '2026-12-01' })])[0]).toBe('CA-001');
    const b = ask({}, now, { work: [work('CA-001', 'in_progress', { assignee: 'Maya', dueDate: '2026-12-20' }), work('PA-002', 'risk_accepted', { dueDate: '2026-12-01' })] }); expect(b.next[0]).toMatchObject({ overdue: true, progress: 'In progress, with Maya, was due 20 December 2026' }); expect(b).toMatchObject({ overdue: 1, open: 4, accepted: 1 }); expect(b.text).toContain('1 task is late.');
  });
  it('points out the change that is worth most, unless it is settled or gives nothing', () => {
    const worth = { 'old-guests': { points: 15, risks: 2 }, 'private-groups': { points: 2, risks: 0 }, 'unused-accounts': { points: 0, risks: 0 } }, b = ask({}, {}, { worth });
    expect(b.gain).toEqual({ id: 'old-guests', title: 'Remove guests who do not sign in', text: 'Gives 15 points and closes 2 combined risks.' }); expect(b.text).toContain('Try first in What if:\n- Remove guests');
    expect(ask({}, {}, { worth, work: [work('ID-003', 'risk_accepted')] }).gain).toMatchObject({ id: 'private-groups', text: 'Gives 2 points.' });
    for (const x of [ask({}, {}), ask({}, {}, { worth: { 'unused-accounts': { points: 0, risks: 0 } } })]) { expect(x.gain).toBeNull(); expect(x.text).not.toContain('What if'); }
  });
  it('puts late reviews, access that stayed and credentials in the text, and nothing when there is none', () => {
    const t = ask({}, {}, { reviews: { late: ['Maya'], kept: [{ person: 'Leo', space: 'Finance' }] }, stops: [{ name: 'Payroll', when: 'runs out 5 January 2027, in 7 days' }] }).text; expect(t).toContain('- Leo in Finance'); expect(t).toContain('late with an access review:\n- Maya'); expect(t).toContain('- Payroll: runs out');
    expect(ask({}, {}, { reviews: { late: [], kept: [] }, stops: [] }).text).toBe(ask({}, {}).text);
  });
  it('only brings up access changes that matter', () => {
    const c = (priority: 'high' | 'low', who: string) => ({ id: who, priority, what: 'Role given', who, detail: 'Global Administrator', start: null }), b = ask({}, {}, { access: { since: '2026-12-28T09:00:00Z', changes: [c('high', 'Maya'), c('low', 'Leo')], gaps: ['Roles were only partly read.'] } });
    expect(b.access.map((x) => x.who)).toEqual(['Maya']); expect(b.text).toContain('Changes to check, since 28 December 2026'); expect(b.text).not.toContain('Leo'); expect(b.caveats).toContain('Roles were only partly read.');
  });
  it('compares with the assessment closest to the period, and never with itself', () => {
    const at = (d: number, overall: number | null = 50) => ({ assessedAt: new Date(Date.UTC(2026, 11, 29) - d * 86_400_000), scores: { overall } }), l = [at(0), at(1), at(6.7), at(8), at(31)];
    expect(briefingBaseline(l, 7)).toBe(l[2]); expect(briefingBaseline(l, 30)).toBe(l[4]); expect(briefingBaseline(l, 90)).toBe(l[4]); expect(briefingBaseline([at(0)], 7)).toBeNull(); expect(briefingBaseline([], 7)).toBeNull();
    const m = [at(0), at(2), at(8, null)]; expect(briefingBaseline(m, 7)).toBe(m[1]); expect(briefingBaseline([at(0), at(8, null)], 7)).toBeNull();
  });
});
