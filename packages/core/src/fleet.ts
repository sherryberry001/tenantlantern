import { briefing, type Briefing, type BriefingInput, isSettled } from './briefing';
import { type ComingItem, whenDue } from './coming-up';
import { compareResults } from './compare';
import { CONTROL_BY_ID } from './controls';
import { n } from './controls/helpers';
import { SEVERITY_WEIGHT } from './scoring';
import type { ControlResult, Severity } from './types';

/** What is known about one tenant. Nothing here crosses tenants: each is read on its own, and only the outcome is put side by side. */
export interface FleetTenant {
  id: string; name: string; assessedAt: Date | null; /** The latest run failed. */ failed: boolean; /** Days between scheduled runs, or null without a schedule. */ every: number | null;
  results: ControlResult[]; /** About a week earlier, or the closest there is. */ before: { at: Date; results: ControlResult[]; score: number | null; coverage: number } | null; score: number | null; coverage: number; work: BriefingInput['work']; lateReviews: number;
  /** Credentials that run out soon, or just did, with nothing newer. Null when applications could not be read. */ stops: Pick<ComingItem, 'title' | 'days'>[] | null;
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
  const stops = [...(t.stops ?? [])].sort((a, b) => a.days - b.days), soon = stops.find((s) => s.days >= 0) ?? stops.at(-1);
  if (soon) add(soon.days >= 0 && soon.days <= 7 ? 75 : 55, soon.days >= 0 && soon.days <= 7 ? 'critical' : 'medium', `${soon.title}: ${soon.days < 0 ? `the credential ran out ${whenDue(soon.days)}` : `a credential runs out ${whenDue(soon.days).toLowerCase()}`}, and there is no newer one${stops.length > 1 ? `. ${n(stops.length - 1, 'more application')} like it` : ''}`, '/coming-up');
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

/** The tenant that needs someone most comes first. Tenants with nothing to say come last, by name. */
export function rankTenants<T extends { f: FleetTenant; why: Reason[] }>(rows: T[]): T[] {
  // The most urgent reason decides. The next one only counts when they are equal, so many small things never outweigh a serious one.
  const apart = (a: T, b: T) => { for (let i = 0; i < Math.max(a.why.length, b.why.length); i++) { const d = (b.why[i]?.weight ?? 0) - (a.why[i]?.weight ?? 0); if (d) return d; } return 0; };
  return [...rows].sort((a, b) => apart(a, b) || a.f.name.localeCompare(b.f.name));
}

export interface FleetLine { id: string; name: string; assessedAt: Date | null; score: number | null; was: number | null; since: Date | null; /** More or less could be read than before, so the two scores are not based on the same checks. */ uneven: boolean; why: Reason[]; /** Someone has to act, not only tidy up. */ needs: boolean; better: string[]; next: Briefing['next'][number] | null }
export interface FleetBriefing { headline: string; lines: FleetLine[]; shared: SharedProblem[]; /** Tenants without readable applications, where a credential can run out unseen. */ unseen: string[]; text: string }
/** One page for someone who looks after several tenants: where to go first, what got better and what they share. */
export function fleetBriefing(list: FleetTenant[], now: Date): FleetBriefing {
  const today = now.toISOString().slice(0, 10), point = (at: Date, score: number | null, coverage: number, results: ControlResult[]) => ({ at: at.toISOString(), score, coverage, results });
  const lines = rankTenants(list.map((f) => ({ f, why: attention(f, now) }))).map(({ f, why }): FleetLine => {
    const b = f.assessedAt ? briefing({ tenant: f.name, today, now: point(f.assessedAt, f.score, f.coverage, f.results), before: f.before && point(f.before.at, f.before.score, f.before.coverage, f.before.results), chains: [], work: f.work, access: null }) : null;
    return { id: f.id, name: f.name, assessedAt: f.assessedAt, score: f.score, was: f.before?.score ?? null, since: f.before?.at ?? null, uneven: !!f.before && f.before.coverage !== f.coverage, why, needs: why.some((r) => r.tone !== 'muted'), better: b?.better.map((x) => x.title) ?? [], next: b?.next[0] ?? null };
  });
  const need = lines.filter((l) => l.needs).length, shared = sharedProblems(list, now), unseen = list.filter((f) => f.assessedAt && !f.stops).map((f) => f.name);
  const headline = !lines.length ? 'There are no tenants yet.' : !need ? `Nothing stands out in ${lines.length === 1 ? 'the tenant' : `the ${lines.length} tenants`}, in what could be read.` : `${need} of ${n(lines.length, 'tenant')} ${need === 1 ? 'needs' : 'need'} someone.`;
  const out = [`Microsoft 365 security, all tenants, ${day(now)} ${now.getUTCFullYear()}`, '', headline, ''];
  for (const l of lines) {
    out.push(`${l.name}: ${l.score === null ? 'no score' : `${l.score} of 100${l.was === null ? '' : l.was === l.score ? `, same as on ${day(l.since!)}` : `, was ${l.was} on ${day(l.since!)}`}`}${l.uneven ? ' (not the same checks could be read)' : ''}`);
    out.push(...l.why.slice(0, 4).map((r) => `- ${r.text}`), ...(l.why.length > 4 ? [`- And ${l.why.length - 4} more`] : []));
    if (l.better.length) out.push(`- Now in place: ${l.better.slice(0, 3).join(' ')}${l.better.length > 3 ? ` And ${l.better.length - 3} more.` : ''}`);
    if (l.next) out.push(`- Do next: ${l.next.title}`); out.push('');
  }
  if (shared.length) out.push('Same problem in several tenants:', ...shared.slice(0, 5).map((p) => `- ${p.fix} (${p.tenants.map((t) => t.name).join(', ')})`), '');
  if (unseen.length) out.push(`Applications could not be read in ${unseen.join(', ')}, so a credential can run out there without being listed.`, '');
  return { headline, lines, shared, unseen, text: out.join('\n') };
}
