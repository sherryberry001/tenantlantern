import { describe, expect, it } from 'vitest';
import { CONTROLS, type TaskInput, tasksFor } from '../src/index';

const today = '2026-12-30', critical = CONTROLS.find((c) => c.severity === 'critical')!.id, low = CONTROLS.find((c) => c.severity === 'low')!.id;
const item = (x: Partial<TaskInput> = {}): TaskInput => ({ tenantId: 't', tenant: 'T', controlId: critical, status: 'open', assigneeId: 'me', requestedBy: null, dueDate: null, acceptedUntil: null, result: { status: 'FAIL', summary: 'Wrong.' }, ...x });
const groups = (xs: TaskInput[], canApprove = true) => tasksFor({ id: 'me', canApprove }, xs, today).map((t) => t.group);

describe('my tasks', () => {
  it('sorts by when it is due, at the edges too', () => {
    const x = tasksFor({ id: 'me', canApprove: false }, [null, '2027-01-07', '2027-01-06', '2026-12-30', '2026-12-29'].map((dueDate) => item({ dueDate })), today); expect(x.map((t) => [t.group, t.days])).toEqual([['late', -1], ['week', 0], ['week', 7], ['later', 8], ['undated', null]]);
  });
  it('gives an approval to people who can approve, but never to the one who asked', () => {
    const asked = item({ status: 'awaiting_approval', assigneeId: 'other', requestedBy: 'other' }); expect(groups([asked])).toEqual(['approve']); expect(groups([asked], false)).toEqual([]);
    expect(groups([{ ...asked, assigneeId: 'me', requestedBy: 'me' }])).toEqual(['waiting']); expect(groups([{ ...asked, assigneeId: 'me' }], false)).toEqual(['waiting']);
  });
  it('leaves out what others have and what is settled, until an accepted risk runs out', () => {
    expect(groups([item({ assigneeId: 'other', dueDate: today }), item({ assigneeId: null }), item({ status: 'resolved' }), item({ status: 'false_positive' }), item({ status: 'risk_accepted', acceptedUntil: '2027-01-31' })])).toEqual([]);
    expect(groups([item({ status: 'risk_accepted', acceptedUntil: '2026-12-01' })])).toEqual(['undated']); expect(groups([item({ assigneeId: null, dueDate: '2026-12-01' })])).toEqual(['nobody']);
  });
  it('puts the most serious first when the date is the same, and says what is known now', () => {
    const x = tasksFor({ id: 'me', canApprove: false }, [item({ controlId: low, dueDate: today, result: null }), item({ dueDate: today }), item({ tenant: 'A', dueDate: today, result: { status: 'PASS', summary: 'Fine.' } })], today);
    expect(x.map((t) => [t.controlId, t.tenant, t.now])).toEqual([[critical, 'A', 'It passed in the latest assessment.'], [critical, 'T', 'Wrong.'], [low, 'T', 'Not assessed yet.']]);
  });
});
