import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Application, comingUp, credentialsToTell, type Datasets, type ReviewRecord, toCalendar, whenDue } from '../src/index';

const now = new Date('2026-12-29T21:00:00Z'), cred = (keyId: string, endDateTime: string, type: 'secret' | 'certificate' = 'secret') => ({ keyId, type, startDateTime: null, endDateTime });
const data = (...apps: [string, ReturnType<typeof cred>[]][]): Datasets => { const d = structuredClone(generateDatasets(PROFILES[0]!, now)); d.applications.data = apps.map(([displayName, credentials]): Application => ({ id: displayName, appId: displayName, displayName, createdDateTime: '', ownerCount: 1, credentials })); return d; };
const work = (controlId: string, status: string, x: object) => ({ controlId, status, assignee: null, dueDate: null, acceptedUntil: null, ...x }), review = (x: Partial<ReviewRecord>): ReviewRecord => ({ owner: 'user:1', ownerName: 'Maya', sentAt: null, dueDate: null, answeredAt: null, remove: [], keep: 0, unclear: 0, unanswered: 0, ...x });

describe('coming up', () => {
  it('counts whole days, whatever the time of day', () => {
    const x = comingUp(data(['A', [cred('1', '2026-12-29T01:00:00Z')]], ['B', [cred('1', '2026-12-30T23:59:00Z')]], ['C', [cred('1', '2027-03-29T00:00:00Z')]], ['D', [cred('1', '2027-03-30T00:00:00Z')]]), [], [], now, 90);
    expect(x.items.map((i) => [i.title, i.days])).toEqual([['A', 0], ['B', 1], ['C', 90]]); expect([0, 1, 5, -1, -4].map(whenDue)).toEqual(['Today', 'Tomorrow', 'In 5 days', '1 day ago', '4 days ago']);
  });
  it('tells a credential with a newer one from one that has nothing after it', () => {
    const x = comingUp(data(['Two', [cred('old', '2027-01-05T00:00:00Z'), cred('new', '2028-01-01T00:00:00Z', 'certificate')]], ['One', [cred('only', '2027-01-05T00:00:00Z')]], ['Gone', [cred('x', '2026-12-20T00:00:00Z')]], ['Replaced', [cred('x', '2026-12-20T00:00:00Z'), cred('y', '2028-01-01T00:00:00Z')]], ['Ancient', [cred('x', '2025-01-01T00:00:00Z')]]), [], [], now, 90).items;
    expect(x.map((i) => [i.title, i.breaks])).toEqual([['Gone', true], ['One', true], ['Two', false]]); expect(x[2]!.detail).toContain('Check which one is in use');
  });
  it('counts several credentials on the same day as one thing to do', () => {
    const x = comingUp(data(['A', [cred('1', '2027-01-05T01:00:00Z'), cred('2', '2027-01-05T09:00:00Z', 'certificate'), cred('3', '2027-01-04T00:00:00Z')]]), [], [], now, 90).items; expect(x.map((i) => [i.days, i.breaks])).toEqual([[6, false], [7, true]]); expect(x[1]!.detail).toContain('2 secrets and certificates run out this day. There is no newer one.');
  });
  it('lists risks, tasks and reviews, but not what is finished', () => {
    const x = comingUp(data(), [work('PA-002', 'risk_accepted', { acceptedUntil: '2027-01-10', dueDate: '2026-12-01' }), work('CA-001', 'in_progress', { dueDate: '2026-12-20', assignee: 'Leo' }), work('CA-002', 'resolved', { dueDate: '2027-01-01' }), work('ID-006', 'false_positive', { dueDate: '2027-01-01' })], [review({ dueDate: '2027-01-02' }), review({ owner: 'user:2', dueDate: '2027-01-02', answeredAt: '2026-12-28T00:00:00Z' })], now, 90).items;
    expect(x.map((i) => [i.kind, i.days])).toEqual([['Task', -9], ['Access review', 4], ['Accepted risk', 12]]); expect(x[0]!.detail).toBe('With Leo.');
  });
  it('says when the applications could not be read', () => {
    const d = data(['A', [cred('1', '2027-01-05T00:00:00Z')]]); d.applications.status = 'partial'; expect(comingUp(d, [], [], now, 90)).toMatchObject({ gaps: [expect.stringContaining('Not all applications')], items: [{ title: 'A' }] });
    d.applications = { ...d.applications, status: 'forbidden', data: null } as never; expect(comingUp(d, [], [], now, 90)).toMatchObject({ gaps: [expect.stringContaining('could not be read')], items: [] });
  });
});
describe('who to tell about a credential', () => {
  const at = (days: number) => new Date(now.getTime() + days * 86_400_000), end = '2027-02-07T00:00:00Z', one = data(['A', [cred('1', end)]]).applications; // 40 days away
  const told = (warn: number, days: number[]) => days.filter((d, k) => credentialsToTell(k ? { at: at(days[k - 1]!), applications: one } : null, { at: at(d), applications: one }, warn).length);
  it('tells once per step with a daily schedule, and follows the setting', () => { const daily = Array.from({ length: 60 }, (_, i) => i); expect(told(30, daily)).toEqual([10, 26, 33, 41]); expect(told(10, daily)).toEqual([30, 33, 41]); expect(told(5, daily)).toEqual([35, 41]); expect(told(30, [0, 28, 56])).toEqual([28, 56]); });
  it('is quiet about one that is replaced, and tells when the newer one is gone', () => {
    const two = data(['A', [cred('1', end), cred('2', '2028-01-01T00:00:00Z')]]).applications; expect(credentialsToTell(null, { at: at(20), applications: two }, 30)).toEqual([]); expect(credentialsToTell({ at: at(19), applications: two }, { at: at(20), applications: one }, 30)).toHaveLength(1);
    expect(credentialsToTell(null, { at: at(20), applications: { ...one, status: 'forbidden', data: null } as never }, 30)).toEqual([]);
  });
});
describe('calendar file', () => {
  const file = (name: string) => toCalendar(comingUp(data([name, [cred('k', '2026-12-31T10:00:00Z')]]), [], [], now, 90).items, { id: 't', name: 'Åkermark; Søn' }, now), unfold = (s: string) => s.replace(/\r\n /g, '');
  it('has one whole-day event per item, also over a new year', () => {
    const f = file('Payroll'); expect(f).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101'); expect(f).toContain('DTSTAMP:20261229T210000Z'); expect(f.match(/BEGIN:VEVENT/g)).toHaveLength(1); expect(f.endsWith('END:VCALENDAR\r\n')).toBe(true); expect(unfold(f)).toContain('SUMMARY:Secret: Payroll (Åkermark\\; Søn)'); expect(file('Payroll')).toBe(f);
  });
  it('cannot be tricked into another event by a name', () => {
    const f = file('x\r\nEND:VEVENT\r\nBEGIN:VEVENT\nSUMMARY:evil, \\'); expect(f.split('\r\n').filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(1); expect(f.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/); expect(unfold(f)).toContain('evil\\, \\\\');
  });
  it('folds long lines without cutting a character', () => {
    const name = 'Å😀ö'.repeat(60), f = file(name); for (const l of f.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75); expect(unfold(f)).toContain(name); expect(f).not.toContain('\uFFFD');
  });
});
