import type { Block } from './reports';
import type { Severity } from './types';
import { LOG_DAYS } from './who-changed';

export const REPORT_DAYS = [30, 90, 365] as const;
/** The period that was asked for, or 90 days. */
export const reportDays = (x: unknown): number => REPORT_DAYS.find((d) => String(d) === x) ?? 90;

/** A saved change, as it was found and answered. Dates are ISO strings. */
export interface ReportedChange {
  seenAt: string; priority: Severity; what: string; who: string; detail: string;
  byName: string | null; byAt: string | null; logRead: boolean;
  answer: 'expected' | 'look' | 'settled' | null; answeredBy: string | null; answeredAt: string | null; note: string;
  /** Whether the latest assessment still has it. null when that is not known. */
  still: boolean | null;
}
export interface ChangeReportInput {
  days: number; /** When the period ends. */ end: string; changes: ReportedChange[]; /** There were more changes than were read. */ cut: boolean;
  /** The assessments in the period, oldest first. `gaps` is what could not be compared, and null when nothing was. */
  assessments: { at: string; /** The one before, which can be from before the period. */ previous: string | null; gaps: string[] | null }[];
}

const long = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const short = (iso: string) => iso.slice(0, 10), count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const MAX = 200, ANSWERED = { expected: 'Expected', look: 'Being looked into', settled: 'Put right' };
const important = (c: ReportedChange) => c.priority === 'critical' || c.priority === 'high';
const by = (c: ReportedChange) => (c.byName ? `${c.byName}${c.byAt ? `, ${short(c.byAt)}` : ''}` : c.logRead ? 'Not in the log' : 'Not known');
const tally = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** What changed in the period, who did it and what was said about it. For a manager or an auditor. */
export function changeReport(d: ChangeReportInput): { summary: string[]; blocks: Block[]; limits: string[] } {
  const all = d.changes, compared = d.assessments.filter((a) => a.gaps && a.previous), blind = d.assessments.filter((a) => !a.gaps && a.previous).length, from = compared[0]?.previous, to = compared.at(-1)?.at, start = d.assessments[0], gaps = tally(compared.flatMap((a) => a.gaps!)).map(([g]) => g);
  const early = !!from && Date.parse(d.end) - Date.parse(from) > (d.days + 1) * 86_400_000;
  const limits = [
    ...(blind ? [`Lantern cannot say that ${count(blind, 'assessment was', 'assessments were')} compared with the one before, so changes from then can be missing. The evidence was gone, or Lantern was older than 0.47.`] : []),
    ...(start && !start.previous ? [`There is no stored assessment from before ${long(start.at)}, so the report cannot start earlier.`] : []),
    ...(early ? [`The first comparison starts on ${long(from!)}, before the period, since that is the last assessment before it.`] : []),
    ...gaps.slice(0, 12).map((g) => `At least once: ${g}`), ...(gaps.length > 12 ? [`And ${gaps.length - 12} more kinds of data that could not be compared every time.`] : []),
    ...(d.cut ? ['There were more changes than one report can hold, so the oldest are missing.'] : []),
    'A change is found when two assessments in a row differ. Something that was changed and changed back in between is not here.',
    `Names come from the audit log in Entra ID, which Lantern reads ${LOG_DAYS} days back. Changes in SharePoint settings and DNS are not in that log. If several people did the same kind of change, all are named.`,
    'Changes are kept for a year, or for the retention time that is set.',
  ];
  if (!from || !to) return { summary: [blind ? 'Lantern cannot say that any assessment in this period was compared with the one before, so this report cannot say what changed.' : 'There are not two assessments to compare in this period, so this report cannot say what changed.'], blocks: [], limits };
  const top = all.filter(important), open = top.filter((c) => !c.answer), look = top.filter((c) => c.answer === 'look'), done = top.filter((c) => c.answer === 'expected' || c.answer === 'settled'), undone = done.filter((c) => c.answer === 'settled' && c.still), medium = all.filter((c) => c.priority === 'medium'), low = all.filter((c) => c.priority === 'low');
  const blocks: Block[] = [{ type: 'facts', items: [['Changes', all.length.toLocaleString('en-US')], ['High priority', String(top.length)], ['Answered', String(done.length)], ['Being looked into', String(look.length)], ['Not answered', String(open.length)]] }];
  const list = (heading: string, rows: ReportedChange[], columns: string[], row: (c: ReportedChange) => string[], text?: string) => {
    if (!rows.length) return;
    blocks.push({ type: 'heading', text: heading }, ...(text ? [{ type: 'text' as const, text }] : []), { type: 'table', columns, rows: rows.slice(0, MAX).map(row) });
    if (rows.length > MAX) blocks.push({ type: 'text', text: `And ${(rows.length - MAX).toLocaleString('en-US')} more. All of them are under Changes, All saved changes.` });
  };
  const base = (c: ReportedChange) => [`${c.what}: ${c.who}`, c.detail, by(c), short(c.seenAt)], COLUMNS = ['Change', 'Details', 'Changed by', 'Found'];
  list('Marked as put right, but still there', undone, [...COLUMNS, 'Answered by'], (c) => [...base(c), c.answeredBy ?? ''], 'The latest assessment still has these changes.');
  list('Nobody has said if these were meant', open, COLUMNS, base, 'High priority means that the change can give wide access or weaken protection. It is not a problem by itself.');
  const answer = (c: ReportedChange) => `${ANSWERED[c.answer!]}. ${c.answeredBy ?? 'Not known'}${c.answeredAt ? `, ${short(c.answeredAt)}` : ''}${c.note ? `. ${c.note}` : ''}`;
  list('Being looked into', look, [...COLUMNS, 'Answer'], (c) => [...base(c), answer(c)]);
  list('Answered', done, [...COLUMNS, 'Answer'], (c) => [...base(c), answer(c)]);
  const NOBODY = 'Nobody named', names = tally(all.map((c) => c.byName ?? NOBODY)).sort((a, b) => Number(a[0] === NOBODY) - Number(b[0] === NOBODY)); // the sort is stable
  if (all.length) blocks.push({ type: 'heading', text: 'Who made the changes' }, { type: 'table', columns: ['Name in the log', 'Changes', 'High priority'], rows: names.slice(0, 25).map(([n, k]) => [n, String(k), String(top.filter((c) => (c.byName ?? NOBODY) === n).length)]) }, ...(names.length > 25 ? [{ type: 'text' as const, text: `And ${names.length - 25} more names.` }] : []));
  list('Medium priority', medium, COLUMNS, base);
  if (low.length) blocks.push({ type: 'heading', text: 'Low priority, by kind' }, { type: 'table', columns: ['Change', 'Number'], rows: tally(low.map((c) => c.what)).map(([w, n]) => [w, String(n)]) });
  return {
    blocks, limits,
    summary: [
      `Between ${long(from)} and ${long(to)}, Lantern made ${count(compared.length, 'comparison')} and found ${all.length ? count(all.length, 'change') : gaps.length ? 'no changes in the data that could be compared' : 'no changes'}.`,
      ...(!all.length ? [] : !top.length ? ['None of them had high priority.'] : [`${count(top.length, 'change')} had high priority. ${open.length || look.length ? [open.length ? `${open.length} ${open.length === 1 ? 'has' : 'have'} no answer` : '', look.length ? `${look.length} ${look.length === 1 ? 'is' : 'are'} being looked into` : ''].filter(Boolean).join(', and ') : `Someone has answered for ${top.length === 1 ? 'it' : 'all of them'}`}.`]),
      ...(blind ? [`${count(blind, 'assessment')} in the period may not have been compared, so there can be more changes.`] : []),
      ...(undone.length ? [`${count(undone.length, 'change is', 'changes are')} marked as put right but still there.`] : []),
    ],
  };
}
