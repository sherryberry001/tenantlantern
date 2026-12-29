import { type BriefingInput, isSettled } from './briefing';
import { compareResults } from './compare';
import { CONTROL_BY_ID } from './controls';
import { n } from './controls/helpers';
import { SEVERITY_WEIGHT } from './scoring';
import type { ControlResult, Severity } from './types';

/** What is known about one tenant. Nothing here crosses tenants: each is read on its own, and only the outcome is put side by side. */
export interface FleetTenant {
  id: string; name: string; assessedAt: Date | null; /** The latest run failed. */ failed: boolean; /** Days between scheduled runs, or null without a schedule. */ every: number | null;
  results: ControlResult[]; /** About a week earlier, or the closest there is. */ before: { at: Date; results: ControlResult[] } | null; coverage: number; work: BriefingInput['work']; lateReviews: number;
}
export interface Reason { text: string; tone: 'critical' | 'medium' | 'muted'; weight: number; path: string }
const DAY = 86_400_000, open = (r: ControlResult) => r.status === 'FAIL' || r.status === 'WARNING';
const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Why a tenant needs someone, the most urgent first. Empty means that nothing stood out in what could be read. */
export function attention(t: FleetTenant, now: Date): Reason[] {
  const out: Reason[] = [], add = (weight: number, tone: Reason['tone'], text: string, path: string) => out.push({ weight, tone, text, path }), today = now.toISOString().slice(0, 10), work = new Map(t.work.map((w) => [w.controlId, w])), settled = (id: string) => isSettled(work.get(id), today);
  if (t.failed) add(100, 'critical', 'The latest assessment failed', '/automation');
  if (!t.assessedAt) { if (!t.failed) add(100, 'medium', 'Never assessed', ''); return out; }
  const severity = (id: string) => CONTROL_BY_ID.get(id)!.severity, changes = t.before ? compareResults(t.before.results, t.results) : [], since = t.before ? day(t.before.at) : '';
  // The result says what is wrong. The title of a check says how it should be, which reads as if all is well.
  const said = new Map(t.results.map((r) => [r.controlId, r.summary])), what = (ids: string[]) => `${ids.slice(0, 2).map((id) => said.get(id)).join(' ')}${ids.length > 2 ? ` And ${ids.length - 2} more.` : ''}`;
  // Something that could not be read before is not worse. It may have been like that all along.
  const worse = changes.filter((c) => (c.kind === 'worse' || (c.kind === 'new' && c.before === 'PASS')) && !settled(c.controlId)).map((c) => c.controlId).sort((a, b) => SEVERITY_WEIGHT[severity(b)] - SEVERITY_WEIGHT[severity(a)]);
  if (worse.length) { const bad = ['critical', 'high'].includes(severity(worse[0]!)); add((bad ? 90 : 60) + Math.min(worse.length, 9), bad ? 'critical' : 'medium', `Worse since ${since}: ${what(worse)}`, '/briefing'); }
  const critical = t.results.filter((r) => open(r) && CONTROL_BY_ID.get(r.controlId)?.severity === 'critical' && !settled(r.controlId) && !worse.includes(r.controlId)).map((r) => r.controlId);
  if (critical.length) add(80 + Math.min(critical.length, 9), 'critical', `Critical: ${what(critical)}`, critical.length === 1 ? `/findings/${critical[0]}` : '/findings');
  const late = t.work.filter((w) => w.dueDate && w.dueDate < today && w.status !== 'resolved' && !settled(w.controlId)).length;
  if (late) add(50, 'medium', `${n(late, 'task is', 'tasks are')} late`, '/remediation');
  const age = Math.floor((now.getTime() - t.assessedAt.getTime()) / DAY);
  if (age > (t.every ? t.every + 3 : 35)) add(40, 'medium', `Not assessed for ${n(age, 'day')}`, '/automation');
  const lost = changes.filter((c) => (c.after === 'UNKNOWN' || c.after === 'ERROR') && c.kind === 'visibility').length;
  if (lost) add(35, 'medium', `${n(lost, 'check')} could be read on ${since}, but not now`, '/briefing');
  if (t.lateReviews) add(30, 'medium', `${n(t.lateReviews, 'access review is', 'access reviews are')} late`, '/graph?view=reviews');
  if (t.coverage < 80) add(20, 'muted', `Only ${t.coverage}% of the checks by weight could be read`, '/settings');
  if (!t.every) add(10, 'muted', 'No schedule', '/automation');
  return out;
}

export interface SharedProblem { controlId: string; title: string; severity: Severity; fix: string; /** Tenants with the problem open. */ tenants: { id: string; name: string; summary: string }[]; /** Tenants where it could be checked. */ checked: number }
/** The same finding in several tenants, so that one way to fix it can be used again. */
export function sharedProblems(list: FleetTenant[], now: Date): SharedProblem[] {
  const today = now.toISOString().slice(0, 10), out = new Map<string, SharedProblem>();
  for (const t of list) for (const r of t.results) {
    const c = CONTROL_BY_ID.get(r.controlId); if (!c || !(r.status === 'PASS' || open(r))) continue;
    const p = out.get(c.id) ?? { controlId: c.id, title: c.title, severity: c.severity, fix: c.remediation.summary, tenants: [], checked: 0 }; p.checked++;
    if (open(r) && !isSettled(t.work.find((w) => w.controlId === c.id), today)) p.tenants.push({ id: t.id, name: t.name, summary: r.summary }); out.set(c.id, p);
  }
  return [...out.values()].filter((p) => p.tenants.length > 1).sort((a, b) => SEVERITY_WEIGHT[b.severity] * b.tenants.length - SEVERITY_WEIGHT[a.severity] * a.tenants.length || a.controlId.localeCompare(b.controlId));
}
