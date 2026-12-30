import type { AccessChange } from './access-changes';
import { compareResults } from './compare';
import { CONTROL_BY_ID } from './controls';
import { n } from './controls/helpers';
import type { RemediationRow } from './reports';
import { fixLeverage, type RiskChain } from './risk-graph';
import { prioritise, SEVERITY_WEIGHT, STATUS_CREDIT } from './scoring';
import type { ControlResult, ResultStatus, Severity } from './types';
import { WHAT_IFS, type WhatIfId, type WhatIfWorth } from './what-if';

const DAY = 86_400_000;
export interface BriefingPoint { at: string; score: number | null; coverage: number; results: ControlResult[] }
export interface BriefingInput {
  tenant: string; /** The day it is read, for due dates. */ today: string; now: BriefingPoint; before: BriefingPoint | null; chains: RiskChain[];
  work: (RemediationRow & { acceptedUntil: string | null })[];
  /** Access is compared between the two latest assessments, which can be a shorter time than the rest. */
  access: { since: string; changes: AccessChange[]; gaps: string[] } | null;
  /** What each change in What if is worth. */ worth?: WhatIfWorth['each'];
  /** Owners who have not answered in time, and access that is still there after a no. */ reviews?: { late: string[]; kept: { person: string; space: string }[] };
  /** Credentials that run out soon with nothing to replace them. */ stops?: { name: string; when: string }[];
}
export interface BriefingItem { controlId: string; title: string; severity: Severity; note: string }
export interface BriefingAction extends BriefingItem { why: string; effort: string; progress: string; overdue: boolean }
export interface Briefing {
  headline: string; tone: 'good' | 'medium' | 'critical' | 'muted'; caveats: string[];
  better: BriefingItem[]; worse: BriefingItem[]; /** Open now, but could not be checked before. */ found: BriefingItem[]; /** Could be checked before, but not now. */ lost: BriefingItem[];
  access: AccessChange[]; next: BriefingAction[]; /** The change in What if that gives most points, when one gives any. Other fixes can be worth more. */ gain: { id: WhatIfId; title: string; text: string } | null; open: number; accepted: number; overdue: number; text: string;
}

/** The latest assessment that is about this many days old, or the oldest one when none is. Half a day of slack, since a schedule drifts. One that read nothing is skipped, or every old finding would look new. */
export function briefingBaseline<T extends { assessedAt: Date; scores: { overall: number | null } }>(newestFirst: T[], days: number): T | null {
  const [now, ...all] = newestFirst, rest = all.filter((a) => a.scores.overall !== null); if (!now || !rest.length) return null;
  return rest.find((a) => now.assessedAt.getTime() - a.assessedAt.getTime() >= (days - 0.5) * DAY) ?? rest.at(-1)!;
}

const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const seen = (s: ResultStatus | null) => s !== null && s !== 'UNKNOWN' && s !== 'ERROR';
const credit = (s: ResultStatus | null) => (s ? STATUS_CREDIT[s] ?? 1 : 1);
const PROGRESS: Record<string, string> = { in_progress: 'In progress', awaiting_approval: 'Waiting for approval', approved: 'Approved, not done yet' };

/** Accepted until a date that has not passed, or marked as not a problem. */
export const isSettled = (w: { status: string; acceptedUntil: string | null } | undefined, today: string) => w?.status === 'false_positive' || (w?.status === 'risk_accepted' && (!w.acceptedUntil || w.acceptedUntil >= today));

/** What changed and what to do next, for someone who does not read findings. Every line comes from a stored result. */
export function briefing(d: BriefingInput): Briefing {
  const { today } = d, work = new Map(d.work.map((w) => [w.controlId, w])), result = new Map(d.now.results.map((r) => [r.controlId, r]));
  const settled = (id: string) => isSettled(work.get(id), today);
  const out: Pick<Briefing, 'better' | 'worse' | 'found' | 'lost'> = { better: [], worse: [], found: [], lost: [] }; let up = 0, down = 0;
  for (const c of d.before ? compareResults(d.before.results, d.now.results) : []) {
    const m = CONTROL_BY_ID.get(c.controlId)!, r = result.get(c.controlId)!, item = (note: string): BriefingItem => ({ controlId: m.id, title: m.title, severity: m.severity, note }), step = Math.abs(credit(c.after) - credit(c.before)) * SEVERITY_WEIGHT[m.severity];
    if (seen(c.before) && !seen(c.after)) out.lost.push(item('Could not be checked this time'));
    else if (!seen(c.before)) { if (c.after !== 'PASS') out.found.push(item(r.summary)); }
    else if (c.kind === 'resolved' || c.kind === 'better') { out.better.push(item(c.after === 'PASS' ? (r.summary === `${m.title}.` ? '' : r.summary) : `Partly in place. ${r.summary}`)); up += step; }
    else if (c.kind === 'new' || c.kind === 'worse') { out.worse.push(item(r.summary)); down += step; }
  }
  const by = (a: BriefingItem, b: BriefingItem) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity] || a.controlId.localeCompare(b.controlId); for (const l of Object.values(out)) l.sort(by);

  const open = prioritise(d.now.results), todo = open.filter((r) => !settled(r.controlId)), breaks = new Map(fixLeverage(d.chains).map((x) => [x.controlId, x.chains])), late = (id: string) => { const w = work.get(id); return !!w?.dueDate && w.dueDate < today && w.status !== 'resolved' && !settled(id); };
  const next = todo.slice(0, 3).map((r): BriefingAction => {
    const m = CONTROL_BY_ID.get(r.controlId)!, w = work.get(r.controlId), x = breaks.get(r.controlId), overdue = late(r.controlId), state = (w && PROGRESS[w.status]) ?? 'Not started';
    return { controlId: m.id, title: m.remediation.summary, severity: m.severity, note: r.summary, why: `${m.rationale}${x ? ` This fix also breaks ${n(x, 'combined risk')}.` : ''}`, effort: m.remediation.effort, overdue, progress: [state, w?.assignee ? `with ${w.assignee}` : '', w?.dueDate ? `${overdue ? 'was due' : 'due'} ${date(w.dueDate)}` : ''].filter(Boolean).join(', ') };
  });
  const best = (Object.entries(d.worth ?? {}) as [WhatIfId, { points: number; risks: number }][]).filter(([id, x]) => x.points > 0 && !settled(WHAT_IFS[id].controlId)).sort((a, z) => z[1].points - a[1].points || z[1].risks - a[1].risks)[0];
  const gain = best ? { id: best[0], title: WHAT_IFS[best[0]].title, text: `Gives ${n(best[1].points, 'point')}${best[1].risks > 0 ? ` and closes ${n(best[1].risks, 'combined risk')}` : ''}.` } : null;
  const access = (d.access?.changes ?? []).filter((c) => c.priority === 'critical' || c.priority === 'high'), since = d.before ? date(d.before.at) : '';
  const [headline, tone]: [string, Briefing['tone']] = !d.before ? ['This is the first assessment, so there is nothing to compare with yet.', 'muted']
    : !up && !down ? [`No check has changed for better or worse since ${since}.`, 'muted'] : !down ? [`Better protected than on ${since}.`, 'good'] : !up ? [`Less protected than on ${since}.`, 'critical']
    : up > down ? [`Better overall than on ${since}, but something got worse.`, 'medium'] : up < down ? [`Worse overall than on ${since}, although something was fixed.`, 'critical'] : [`Some things got better and some got worse since ${since}.`, 'medium'];
  const caveats = [
    ...(out.lost.length ? [`${n(out.lost.length, 'check')} could not be read this time, so this can look better than it is.`] : []),
    ...(d.now.coverage < 100 ? [`${d.now.coverage}% of the checks by weight could be read. The rest is unknown, not safe.`] : []),
    ...(d.before && !d.access ? ['Changes in access could not be compared, because the details of the assessment before are not stored.'] : []), ...(d.access?.gaps ?? []),
  ];
  const b = { headline, tone, caveats, ...out, access, next, gain, open: todo.length, accepted: open.length - todo.length, overdue: todo.filter((r) => late(r.controlId)).length };
  return { ...b, text: toText(d, b) };
}

/** Short enough to paste in a mail. The page has the rest. */
function toText(d: BriefingInput, b: Omit<Briefing, 'text'>): string {
  const lines = [`Microsoft 365 security, ${d.tenant}, ${date(d.now.at)}`, '', b.headline, `Security score: ${d.now.score ?? 'not available'}${d.now.score === null ? '' : ' of 100'}${d.before && d.before.score !== null ? ` (was ${d.before.score})` : ''}.`, ''], MAX = 5;
  const list = (title: string, xs: string[]) => { if (xs.length) lines.push(title, ...xs.slice(0, MAX).map((x) => `- ${x}`), ...(xs.length > MAX ? [`- and ${xs.length - MAX} more`] : []), ''); };
  list('Now in place:', b.better.map((x) => x.title)); list('No longer in place:', b.worse.map((x) => `${x.title}. ${x.note}`)); list('Found now, could not be checked before:', b.found.map((x) => `${x.title}. ${x.note}`)); list('Could not be checked this time:', b.lost.map((x) => x.title));
  list(d.access ? `Changes to check, since ${date(d.access.since)}:` : '', b.access.map((x) => `${x.what}: ${x.who}, ${x.detail}${x.by ? ` (changed by ${x.by.who})` : ''}`));
  if (b.next.length) lines.push('Do this next:', ...b.next.flatMap((x, i) => [`${i + 1}. ${x.title}`, `   ${x.note} ${x.why}`, `   ${x.progress}.`]), '');
  list('Integrations that can stop soon:', (d.stops ?? []).map((x) => `${x.name}: ${x.when}`));
  list('Access that an owner said no to, but is still there:', (d.reviews?.kept ?? []).map((x) => `${x.person} in ${x.space}`)); list('Owners who are late with an access review:', d.reviews?.late ?? []);
  if (b.gain) lines.push('Try first in What if:', `- ${b.gain.title}. ${b.gain.text} That is the most of the changes there. See who it affects before you do it.`, '');
  if (b.overdue) lines.push(`${n(b.overdue, 'task is', 'tasks are')} late.`, ''); if (b.caveats.length) lines.push('Good to know:', ...b.caveats.map((x) => `- ${x}`), '');
  return lines.join('\n');
}
