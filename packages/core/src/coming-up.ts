import { type BriefingInput, isSettled } from './briefing';
import { CONTROL_BY_ID } from './controls';
import { n } from './controls/helpers';
import { againOn, type ReviewRecord } from './review-status';
import type { Datasets } from './types';

const DAY = 86_400_000;
/** How long something that has passed stays in the list. Older credentials are in finding APP-003. */
export const RECENT = 30;
export type ComingKind = 'Secret' | 'Certificate' | 'Accepted risk' | 'Task' | 'Access review';
export interface ComingItem { id: string; date: string; /** Days from today. Negative is late. */ days: number; kind: ComingKind; title: string; detail: string; path: string; /** Something stops working if nobody acts. */ breaks: boolean }
export interface ComingUp { items: ComingItem[]; gaps: string[] }

/** Everything with an end date, the first one first. Only dates that are recorded: nothing here is a guess. */
export function comingUp(d: Pick<Datasets, 'applications'>, work: BriefingInput['work'], reviews: ReviewRecord[], now: Date, within: number, repeatMonths = 0): ComingUp {
  const today = now.toISOString().slice(0, 10), items: ComingItem[] = [], gaps: string[] = [], away = (date: string) => Math.round((Date.parse(date) - Date.parse(today)) / DAY);
  const add = (x: Omit<ComingItem, 'days'>) => { const days = away(x.date); if (days <= within) items.push({ ...x, days }); };
  const apps = ['ok', 'partial'].includes(d.applications.status) ? d.applications.data : null;
  if (!apps) gaps.push('Applications could not be read, so secrets and certificates that run out are missing here.');
  else if (d.applications.status === 'partial') gaps.push('Not all applications could be read, so secrets and certificates can be missing here.');
  for (const a of apps ?? []) {
    const last = a.credentials.reduce((m, c) => (c.endDateTime > m ? c.endDateTime : m), '');
    // Several that run out the same day are one thing to do.
    const byDay = new Map<string, typeof a.credentials>(); for (const c of a.credentials) byDay.set(c.endDateTime.slice(0, 10), [...(byDay.get(c.endDateTime.slice(0, 10)) ?? []), c]);
    for (const [date, same] of byDay) {
      const c = same[0]!, many = same.length > 1;
      const newer = last.slice(0, 10) > date, what = c.type === 'secret' ? 'secret' : 'certificate'; if (away(date) < (newer ? 0 : -RECENT)) continue;
      add({ id: `credential:${a.id}:${c.keyId}`, date, kind: c.type === 'secret' ? 'Secret' : 'Certificate', title: a.displayName, path: '/identity?view=credentials', breaks: !newer, detail: (many ? `${same.length} secrets and certificates run out this day. ` : '') + (newer ? `The application also has a credential that lasts longer. Check which one is in use.` : away(date) < 0 ? many ? 'There is no newer one.' : `The ${what} has run out, and there is no newer one.` : `There is no newer one. If ${many ? 'they are' : 'it is'} in use, the integration stops that day.`) });
    }
  }
  for (const w of work) {
    const c = CONTROL_BY_ID.get(w.controlId); if (!c) continue; const path = `/findings/${c.id}`;
    if (w.status === 'risk_accepted') { if (w.acceptedUntil && w.acceptedUntil >= today) add({ id: `risk:${c.id}`, date: w.acceptedUntil, kind: 'Accepted risk', title: c.title, detail: 'The finding opens again. Decide if the risk is still fine, or fix it before.', path, breaks: false }); }
    else if (w.dueDate && w.status !== 'resolved' && !isSettled(w, today)) add({ id: `task:${c.id}`, date: w.dueDate, kind: 'Task', title: c.remediation.summary, detail: w.assignee ? `With ${w.assignee}.` : 'Nobody has it.', path, breaks: false });
  }
  for (const r of reviews) if (r.dueDate && !r.answeredAt) add({ id: `review:${r.owner}`, date: r.dueDate, kind: 'Access review', title: `Answer from ${r.ownerName}`, detail: r.dueDate < today ? 'The answer is late. There is a reminder to copy.' : 'Waiting for the owner to answer.', path: `/graph?${new URLSearchParams({ view: 'reviews', from: r.owner })}`, breaks: false });
  // Lists that went out together come back together. That is one thing to do, not one per owner.
  const again = new Map<string, ReviewRecord[]>(); if (repeatMonths) for (const r of reviews) if (r.answeredAt) { const day = againOn(r.answeredAt, repeatMonths); again.set(day, [...(again.get(day) ?? []), r]); }
  for (const [date, same] of again) { const one = same.length === 1 ? same[0]! : null; add({ id: one ? `again:${one.owner}` : `again:${date}`, date, kind: 'Access review', title: one ? `Ask ${one.ownerName} again` : `Ask ${same.length} owners again`, detail: `${repeatMonths} months since the last answer.`, path: `/graph?${new URLSearchParams(one ? { view: 'reviews', from: one.owner } : { view: 'reviews' })}`, breaks: false }); }
  return { items: items.sort((a, b) => a.date.localeCompare(b.date) || Number(b.breaks) - Number(a.breaks) || a.title.localeCompare(b.title)), gaps };
}
export const whenDue = (days: number) => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 0 ? `In ${n(days, 'day')}` : `${n(-days, 'day')} ago`);

/** Credentials to tell someone about now: when one comes inside the warning time, with 14 and 7 days left, and when it has run out. Not at every assessment. */
export function credentialsToTell(before: { at: Date; applications: Datasets['applications'] } | null, now: { at: Date; applications: Datasets['applications'] }, warn: number): ComingItem[] {
  const steps = [warn, ...[14, 7].filter((d) => d < warn), -1], step = (i: ComingItem) => steps.filter((d) => i.days <= d).length;
  const stops = (x: typeof now) => comingUp({ applications: x.applications }, [], [], x.at, warn).items.filter((i) => i.breaks), told = new Map((before ? stops(before) : []).map((i) => [i.id, step(i)]));
  return stops(now).filter((i) => step(i) > (told.get(i.id) ?? 0));
}

/** Names come from the tenant, so everything that has a meaning in a calendar file is escaped. */
const text = (s: string) => s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
/** Lines are at most 75 bytes, and never cut inside a character. */
function fold(line: string): string {
  const out: string[] = []; let cur = '', size = 0;
  for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (size + b > 74) { out.push(cur); cur = ''; size = 0; } cur += ch; size += b; }
  return [...out, cur].join('\r\n ');
}
/** An iCalendar file with one whole-day event per item. The same item keeps its id, so a new file updates the old event in most calendars. */
export function toCalendar(items: ComingItem[], tenant: { id: string; name: string }, now: Date): string {
  const day = (iso: string, plus = 0) => new Date(Date.parse(iso) + plus * DAY).toISOString().slice(0, 10).replace(/-/g, ''), stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TenantLantern//Coming up//EN', ...items.flatMap((x) => ['BEGIN:VEVENT', `UID:${text(`${tenant.id}-${x.id}`).replace(/\s/g, '-')}@tenantlantern`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(x.date)}`, `DTEND;VALUE=DATE:${day(x.date, 1)}`, `SUMMARY:${text(`${x.kind}: ${x.title} (${tenant.name})`)}`, `DESCRIPTION:${text(x.detail)}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(`${x.kind}: ${x.title}`)}`, `TRIGGER:-P${x.breaks ? 14 : 3}D`, 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
