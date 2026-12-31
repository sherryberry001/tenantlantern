'use server';
import { ACCOUNT_KINDS, askedAlready, carryOver, CONTROL_BY_ID, isLang, MAX_ASKED, MAX_LISTED, MAX_LISTS, REPEATS, reviewStatus, ownerReview, ownersToAsk, reviewOverview, questionsByPerson, withKinds, TIERS, type AccountKind, type PermissionTier, WHAT_IFS } from '@lantern/core';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { inWorkspace, type Tx } from '@/db/client';
import { accessReviewRounds, accessReviews, assessments, changeLog, jobs, notifications, remediation, remediationEvents, schedules, tenantAccess, tenants, users, workspaces, type TenantSettings, type WorkStatus } from '@/db/schema';
import { ANSWER } from '@/components/change-labels';
import { config, isDemo } from './config';
import { getDb } from './db';
import { nextRun } from './jobs';
import { log, reason } from './log';
import { allow } from './rate-limit';
import { activeJob, assessment, audit, CHANGE_DAYS, datasetsOf, forgetChanges, latest, saveSettings, settingsOf } from './repo';
import { checkTransition, WORK_LABEL } from './roles';
import { need, Refused, requireTenant, requireViewer, session, type TenantContext } from './session';
import type { Role } from '@/db/schema';

export interface Result { ok?: true; error?: string }
const MAX_KINDS = 2000;
const isControl = (id: string) => CONTROL_BY_ID.has(id);
const today = () => new Date().toISOString().slice(0, 10);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Role check, rate limit, one transaction, refresh. Expected refusals become messages; the rest is logged. */
async function act(tenantId: string, min: Role, fn: (tx: Tx, c: TenantContext) => Promise<void>): Promise<Result> {
  const c = await requireTenant(tenantId);
  try {
    need(c.viewer, min);
    if (!allow(`act:${c.viewer.id}`, 60)) throw new Refused('Too many changes at once. Wait a minute.');
    await c.run((tx) => fn(tx, c));
    revalidatePath(`/t/${c.tenant.id}`, 'layout');
    return { ok: true };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0]?.message ?? 'Check the values and try again.' };
    log.error({ reason: reason(e) }, 'action failed');
    return { error: 'Something went wrong. Nothing was changed.' };
  }
}
const entry = (c: TenantContext, action: string, detail = '') => ({ workspaceId: c.viewer.workspaceId, tenantId: c.tenant.id, actor: c.viewer.name, action, detail });

export async function setTheme(theme: 'light' | 'dark') {
  (await cookies()).set('theme', theme === 'light' ? 'light' : 'dark', { path: '/', maxAge: 31_536_000, sameSite: 'lax' });
}
export async function switchPersona(id: string) {
  if (!isDemo()) return;
  const { DEMO } = await import('./demo');
  if (!DEMO.people.some((p) => p.id === id)) return;
  const s = await session();
  Object.assign(s, { userId: id, workspaceId: DEMO.workspaceId, issuedAt: Date.now() });
  await s.save();
}

export async function startAssessment(tenantId: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    if (await activeJob(tx)) throw new Refused('An assessment is already running.');
    if (!allow(`run:${c.tenant.id}`, 10, 10 * 60_000)) throw new Refused('Ten assessments in ten minutes is the limit.');
    await tx.insert(jobs).values({ tenantId: c.tenant.id, trigger: 'manual' });
    await audit(tx, entry(c, 'assessment.started'));
  });
}
export async function markNotificationsRead(tenantId: string) {
  return act(tenantId, 'viewer', async (tx) => { await tx.update(notifications).set({ readAt: new Date() }).where(isNull(notifications.readAt)); });
}

/* ---------- Remediation ---------- */
async function item(tx: Tx, tenantId: string, controlId: string) {
  if (!isControl(controlId)) throw new Refused('Unknown control.');
  await tx.insert(remediation).values({ tenantId, controlId }).onConflictDoNothing();
  return (await tx.select().from(remediation).where(eq(remediation.controlId, controlId)).for('update'))[0]!;
}
const event = (tx: Tx, c: TenantContext, controlId: string, kind: string, body: string) => tx.insert(remediationEvents).values({ tenantId: c.tenant.id, controlId, actor: c.viewer.name, kind, body });

export async function changeStatus(tenantId: string, controlId: string, to: WorkStatus, input: { reason?: string; until?: string }): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const why = z.string().max(1000).optional().parse(input.reason), until = Day.optional().parse(input.until || undefined);
    const w = await item(tx, c.tenant.id, controlId);
    const r = checkTransition({ from: w.status, to, role: c.viewer.role, userId: c.viewer.id, requestedBy: w.requestedBy, reason: why, until, today: today() });
    if (!r.ok) throw new Refused(r.error);
    await tx.update(remediation).set({ status: to, updatedAt: new Date(), requestedBy: to === 'awaiting_approval' ? c.viewer.id : to === 'approved' ? w.requestedBy : null, acceptedUntil: to === 'risk_accepted' ? until! : null }).where(eq(remediation.id, w.id));
    await event(tx, c, controlId, 'status', `${WORK_LABEL[to]}${until && to === 'risk_accepted' ? ` until ${until}` : ''}.${why ? ` ${why.trim()}` : ''}`);
    await audit(tx, entry(c, `remediation.${to}`, controlId));
  });
}
interface Planned { assigneeId: string; dueDate: string }
/** Owner and date of one task. Gives false when it already says the same, so that saving twice leaves no extra trace. */
async function plan(tx: Tx, c: TenantContext, controlId: string, input: Planned, from = ''): Promise<boolean> {
  const due = input.dueDate ? Day.parse(input.dueDate) : null;
  let name = 'nobody', assigneeId: string | null = null;
  if (input.assigneeId) {
    const [u] = await tx.select({ id: users.id, name: users.name }).from(users).innerJoin(tenantAccess, and(eq(tenantAccess.userId, users.id), eq(tenantAccess.tenantId, c.tenant.id))).where(eq(users.id, z.uuid().parse(input.assigneeId)));
    if (!u) throw new Refused('That person has no access to this tenant.');
    name = u.name; assigneeId = u.id;
  }
  const w = await item(tx, c.tenant.id, controlId); if (w.assigneeId === assigneeId && w.dueDate === due) return false;
  await tx.update(remediation).set({ assigneeId, dueDate: due, updatedAt: new Date() }).where(eq(remediation.id, w.id));
  await event(tx, c, controlId, 'plan', `Assigned to ${name}${due ? `, due ${due}` : ''}.${from}`);
  await audit(tx, entry(c, 'remediation.planned', controlId)); return true;
}
export async function planWork(tenantId: string, controlId: string, input: Planned): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => { await plan(tx, c, controlId, input); });
}
/** Owners and dates for the steps of a change plan, all or none of them. */
export async function planSteps(tenantId: string, steps: (Planned & { controlId: string; step: number })[]): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const list = z.array(z.object({ step: z.int().min(1).max(99), controlId: z.string().refine(isControl, 'Unknown control.'), assigneeId: z.string(), dueDate: z.string() })).max(Object.keys(WHAT_IFS).length).parse(steps); let saved = 0;
    const now = new Map((await tx.select().from(remediation)).map((w) => [w.controlId, w]));
    for (const s of list) {
      const w = now.get(s.controlId); if ((w?.assigneeId ?? '') === s.assigneeId && (w?.dueDate ?? '') === s.dueDate) continue;
      if (s.dueDate && s.dueDate !== w?.dueDate && s.dueDate < today()) throw new Refused(`Step ${s.step} has a date that has passed.`);
      if (await plan(tx, c, s.controlId, s, ` Step ${s.step} in a change plan.`)) saved++;
    }
    if (!saved) throw new Refused('Nothing to save. Choose an owner or a date first.');
  });
}
export async function addNote(tenantId: string, controlId: string, body: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const text = z.string().trim().min(1, 'Write something first.').max(2000, 'Keep the note under 2000 characters.').parse(body);
    await item(tx, c.tenant.id, controlId);
    await event(tx, c, controlId, 'note', text);
  });
}
/** Demo only: changes the simulated tenant so that a reassessment can show the effect of a fix. */
export async function simulateFix(tenantId: string, controlId: string, fixed: boolean): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    if (!isDemo() || c.tenant.mode !== 'demo') throw new Refused('This is only possible in the demo.');
    if (!isControl(controlId)) throw new Refused('Unknown control.');
    const [t] = await tx.select().from(tenants).where(eq(tenants.id, c.tenant.id)).for('update');
    const set = new Set(t!.settings.demoFixes ?? []);
    if (fixed) set.add(controlId); else set.delete(controlId);
    await saveSettings(tx, c.tenant.id, { ...t!.settings, demoFixes: [...set] });
    await event(tx, c, controlId, 'simulation', fixed ? 'Applied the fix in the simulated tenant. Run an assessment to verify it.' : 'Removed the simulated fix.');
    await audit(tx, entry(c, fixed ? 'demo.fix_simulated' : 'demo.fix_removed', controlId));
  });
}

/* ---------- Access reviews ---------- */
async function reviewOf(tx: Tx, c: TenantContext, owner: string) {
  const l = await latest(tx), d = l && (await datasetsOf(tx, l.assessment.id)), r = d && ownerReview(d, z.string().max(100).parse(owner), l.assessment.assessedAt, settingsOf(c.tenant.settings).inactiveUserDays);
  if (!r) throw new Refused('That person owns nothing in the latest assessment, or cannot sign in.');
  return { r, d: d!, at: l!.assessment.assessedAt };
}
type ReviewRow = typeof accessReviews.$inferSelect;
const asRecord = (r: ReviewRow) => ({ ...r, sentAt: r.sentAt?.toISOString() ?? null, answeredAt: r.answeredAt?.toISOString() ?? null });
const current = async (tx: Tx, owner: string) => (await tx.select().from(accessReviews).where(eq(accessReviews.owner, owner)).for('update'))[0];
/** The answers of a finished round are kept when the next one starts. */
async function keepRounds(tx: Tx, rows: ReviewRow[]) {
  const done = rows.flatMap(({ updatedAt: _, answeredAt, ...r }) => (answeredAt ? [{ ...r, answeredAt }] : []));
  if (done.length) await tx.insert(accessReviewRounds).values(done).onConflictDoNothing();
}
/** Lantern sends nothing. This only remembers that someone did. A new round keeps the earlier answers as history, a new date does not send again. */
export async function markReviewSent(tenantId: string, owner: string, due: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const dueDate = Day.parse(due), { r, d, at } = await reviewOf(tx, c, owner), now = new Date();
    if (dueDate < today()) throw new Refused('Choose a date from today and on.');
    const old = await current(tx, r.owner.id), waiting = !!old?.sentAt && !old.answeredAt, v = { ownerName: r.owner.name, sentAt: waiting ? old.sentAt : now, dueDate, answeredAt: null, remove: !old ? [] : waiting ? old.remove : carryOver(d, at, asRecord(old)), keep: 0, unclear: 0, unanswered: 0, listed: null, updatedAt: now };
    if (old) await keepRounds(tx, [old]);
    await tx.insert(accessReviews).values({ tenantId: c.tenant.id, owner: r.owner.id, ...v }).onConflictDoUpdate({ target: [accessReviews.tenantId, accessReviews.owner], set: v });
    await audit(tx, entry(c, waiting ? 'review.date_changed' : 'review.sent', r.owner.name));
  });
}
/** Everyone in a downloaded bundle. Owners with a review going on, or a recent answer, are left as they are. */
export async function markReviewsSent(tenantId: string, owners: string[], due: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const dueDate = Day.parse(due), wanted = new Set(z.array(z.string().max(100)).min(1).max(MAX_LISTS).parse(owners)), l = await latest(tx), d = l && (await datasetsOf(tx, l.assessment.id)), o = d && reviewOverview(d, l.assessment.assessedAt, settingsOf(c.tenant.settings).inactiveUserDays), now = new Date();
    if (dueDate < today()) throw new Refused('Choose a date from today and on.');
    const old = new Map((await tx.select().from(accessReviews).where(inArray(accessReviews.owner, [...wanted])).for('update')).map((x) => [x.owner, x])), records = [...old.values()].map(asRecord);
    const rows = o ? ownersToAsk(o, askedAlready(d, l.assessment.assessedAt, records, today(), c.tenant.settings.reviewMonths)).filter((x) => wanted.has(x.id)) : [], again = rows.flatMap((x) => old.get(x.id) ?? []);
    await keepRounds(tx, again); if (again.length) await tx.delete(accessReviews).where(inArray(accessReviews.owner, again.map((x) => x.owner)));
    const added = rows.length ? await tx.insert(accessReviews).values(rows.map((x) => ({ tenantId: c.tenant.id, owner: x.id, ownerName: x.name, sentAt: now, dueDate, remove: old.has(x.id) ? carryOver(d!, l!.assessment.assessedAt, asRecord(old.get(x.id)!)) : [], updatedAt: now }))).onConflictDoNothing().returning({ owner: accessReviews.owner }) : [];
    if (!added.length) throw new Refused('These owners already have a status, or own nothing now.');
    await audit(tx, entry(c, 'review.sent', `${added.length} owners`));
  });
}
/** Keeps the numbers, who was on the list and who to remove, as ids. The file and the comments never leave the browser. */
export async function saveReviewAnswers(tenantId: string, owner: string, input: { remove: string[]; keep: number; unclear: number; unanswered: number }): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const Count = z.number().int().min(0), v = z.object({ remove: z.array(z.string().max(100)).max(50_000), keep: Count, unclear: Count, unanswered: Count }).parse(input), { r, d, at } = await reviewOf(tx, c, owner), now = new Date();
    const listed = new Set(r.spaces.flatMap((s) => s.people.map((p) => `${s.id.slice(6)}/${p.id}`))), remove = [...new Set(v.remove)];
    if (remove.some((k) => !listed.has(k)) || remove.length + v.keep + v.unclear + v.unanswered !== listed.size) throw new Refused('The access has changed since you opened the file. Reload the page and choose the file again.');
    if (remove.length + v.keep === 0) throw new Refused('There is no clear answer to save.');
    // A no from earlier in this round stays, also when the person is already gone from the list.
    const old = await current(tx, r.owner.id), next = !!old && reviewStatus(d, at, asRecord(old), today(), c.tenant.settings.reviewMonths).state === 'again', earlier = !old ? [] : next ? carryOver(d, at, asRecord(old)) : old.remove;
    // An answer to a list nobody marked as sent, long after the last one, is a round of its own.
    if (next) await keepRounds(tx, [old!]);
    const set = { ...(next && { sentAt: null, dueDate: null }), ownerName: r.owner.name, answeredAt: now, remove: [...remove, ...earlier.filter((k) => !listed.has(k))], listed: listed.size > MAX_LISTED ? null : [...listed], keep: v.keep, unclear: v.unclear, unanswered: v.unanswered, updatedAt: now };
    await tx.insert(accessReviews).values({ tenantId: c.tenant.id, owner: r.owner.id, ...set }).onConflictDoUpdate({ target: [accessReviews.tenantId, accessReviews.owner], set });
    await audit(tx, entry(c, 'review.answered', `${r.owner.name}: ${remove.length} to remove, ${v.keep} to keep`));
  });
}
/** Takes back the round. If it had no answer yet, the one before is the latest again. */
export async function clearReview(tenantId: string, owner: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const id = z.string().max(100).parse(owner), old = await current(tx, id); if (!old) return;
    await tx.delete(accessReviews).where(eq(accessReviews.owner, id));
    const [before] = old.answeredAt ? [] : await tx.select().from(accessReviewRounds).where(eq(accessReviewRounds.owner, id)).orderBy(desc(accessReviewRounds.answeredAt)).limit(1);
    if (before) { await tx.delete(accessReviewRounds).where(and(eq(accessReviewRounds.owner, id), eq(accessReviewRounds.answeredAt, before.answeredAt))); await tx.insert(accessReviews).values({ ...before, updatedAt: before.answeredAt }); }
    await audit(tx, entry(c, 'review.cleared', old.ownerName));
  });
}
/** How long an answer lasts. 0 means that reviews are not repeated. */
export async function saveReviewRepeat(tenantId: string, months: number): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    if (months !== 0 && !(REPEATS as readonly number[]).includes(months)) throw new Refused('Choose one of the times in the list.');
    await patch(tx, c, (s) => ({ ...s, reviewMonths: months || undefined }), months ? `Access reviews every ${months} months` : 'Access reviews are not repeated');
  });
}

/* ---------- Settings ---------- */
const Num = (min: number, max: number, label: string) => z.coerce.number({ error: `${label} must be a number.` }).int().min(min, `${label} must be at least ${min}.`).max(max, `${label} can be at most ${max}.`);
const patch = async (tx: Tx, c: TenantContext, fn: (s: TenantSettings) => TenantSettings, detail: string, action = 'settings.changed') => {
  const [t] = await tx.select().from(tenants).where(eq(tenants.id, c.tenant.id)).for('update');
  await saveSettings(tx, c.tenant.id, fn(t!.settings));
  await audit(tx, entry(c, action, detail));
};
export async function saveAssessmentSettings(tenantId: string, f: Record<string, string>): Promise<Result> {
  return act(tenantId, 'admin', async (tx, c) => {
    const v = z.object({ inactiveUserDays: Num(14, 730, 'Inactive accounts'), inactiveSiteDays: Num(30, 1095, 'Inactive sites'), credentialWarningDays: Num(1, 365, 'Credential warning'), maxGlobalAdmins: Num(2, 50, 'Global Administrators') }).parse(f);
    await patch(tx, c, (s) => ({ ...s, assessment: v }), 'Assessment limits');
  });
}
/** The language of the messages people copy. Changes nothing in the app itself. */
export async function saveMessageLanguage(tenantId: string, lang: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    if (!isLang(lang)) throw new Refused('Choose one of the languages in the list.');
    await patch(tx, c, (s) => ({ ...s, messageLanguage: lang }), `Messages in ${lang === 'sv' ? 'Swedish' : 'English'}`);
  });
}
export type AskStep = 'sent' | 'answered' | 'clear';
/** Remembers that someone was asked, or has answered. What the message was about is read here, not taken from the browser. */
export async function saveAsked(tenantId: string, id: string, step: AskStep): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const s = z.enum(['sent', 'answered', 'clear']).parse(step), key = z.string().max(100).parse(id), before = c.tenant.settings.asked, old = before && Object.hasOwn(before, key) ? before[key] : undefined;
    if (s === 'clear') { if (old) await patch(tx, c, (x) => { const asked = { ...x.asked }; delete asked[key]; return { ...x, asked }; }, old.name, 'question.cleared'); return; }
    const l = await latest(tx), d = l && (await datasetsOf(tx, l.assessment.id)); if (!l || !d) throw new Refused('There is no assessment to read the questions from.');
    const q = questionsByPerson(withKinds(d, c.tenant.settings.accountKinds), l.assessment.assessedAt, settingsOf(c.tenant.settings).inactiveUserDays, 'en', {}, settingsOf(c.tenant.settings).inactiveSiteDays), group = q.groups.find((g) => `group:${g.key}` === key), p = q.people.find((x) => x.id === key), name = group?.title ?? p?.name;
    if (!name) throw new Refused('There is no question to that person in the latest assessment. Reload the page.');
    if (s === 'answered' && (group || !old)) throw new Refused('Mark it as sent first.');
    const now = new Date().toISOString(), items = p?.items ?? [];
    await patch(tx, c, (x) => {
      const prev = x.asked?.[key], asked = { ...x.asked, [key]: s === 'sent' ? { name, at: now, items } : { name, at: prev?.at ?? now, answeredAt: now, /* An answer covers what was asked. What came later is still new, until someone says that it is answered too. */ items: prev && !prev.answeredAt ? prev.items : items } };
      if (Object.keys(asked).length > MAX_ASKED) throw new Refused(`At most ${MAX_ASKED} people can be followed. Clear some that are done.`);
      return { ...x, asked };
    }, name, s === 'sent' ? 'question.sent' : 'question.answered');
  });
}
/** An empty kind means an ordinary person. Changes nothing in Microsoft 365. */
export async function saveAccountKind(tenantId: string, userId: string, kind: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const k = z.enum(['', ...Object.keys(ACCOUNT_KINDS)] as ['', AccountKind], { error: 'Choose one of the kinds in the list.' }).parse(kind), l = await assessment(tx), u = l && (await datasetsOf(tx, l.id))?.users.data?.find((x) => x.id === userId);
    if (!u) throw new Refused('That account is not in the latest assessment.');
    await patch(tx, c, (s) => {
      const next = { ...s.accountKinds }; if (k) next[u.id] = k; else delete next[u.id];
      if (Object.keys(next).length > MAX_KINDS) throw new Refused(`At most ${MAX_KINDS} accounts can be marked.`);
      return { ...s, accountKinds: next };
    }, `${u.displayName}: ${k ? ACCOUNT_KINDS[k].label : 'Person'}`, 'account.marked');
  });
}
/** Says whether a change was meant. Nothing changes in Microsoft 365. */
export async function answerChange(tenantId: string, id: number, answer: 'expected' | 'look' | 'settled' | null, note: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const a = z.enum(['expected', 'look', 'settled']).nullable().parse(answer), text = z.string().trim().max(300, 'A note can have 300 characters.').parse(note), who = eq(changeLog.id, z.number().int().positive().parse(id));
    const [r] = await tx.update(changeLog).set(a ? { answer: a, note: text, answeredBy: c.viewer.name, answeredAt: new Date() } : { answer: null, note: '', answeredBy: null, answeredAt: null }).where(who).returning();
    if (!r) throw new Refused('That change is no longer saved.');
    await audit(tx, entry(c, 'change.answered', `${r.what}: ${r.who}. ${a ? ANSWER[a] : 'Answer removed'}${text && a ? `. ${text}` : ''}`));
  });
}
/** Exactly the changes in the message. Those that got an answer in the meantime are left as they are. */
export async function markChangesAsked(tenantId: string, person: string, ids: number[]): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const who = z.string().max(100).parse(person), wanted = z.array(z.number().int().positive()).min(1).max(500).parse(ids), l = await latest(tx), u = l && (await datasetsOf(tx, l.assessment.id))?.users.data?.find((x) => x.id === who);
    if (!u) throw new Refused('That account is not in the latest assessment.');
    const rows = await tx.update(changeLog).set({ answer: 'look', note: `Asked ${u.displayName}`.slice(0, 300), answeredBy: c.viewer.name, answeredAt: new Date() }).where(and(inArray(changeLog.id, wanted), isNull(changeLog.answer), sql`${changeLog.byIds} ? ${who}`)).returning({ id: changeLog.id });
    if (!rows.length) throw new Refused('These changes already have an answer.');
    await audit(tx, entry(c, 'change.asked', `${u.displayName}: ${rows.length} ${rows.length === 1 ? 'change' : 'changes'}`));
  });
}
export async function savePrices(tenantId: string, currency: string, prices: Record<string, string>): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    const cur = z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code, such as USD.').parse(currency.toUpperCase());
    const list = z.record(z.string().regex(/^[\w-]{1,64}$/), z.coerce.number().min(0, 'A price cannot be negative.').max(100_000)).parse(Object.fromEntries(Object.entries(prices).filter(([, v]) => v.trim() !== '')));
    await patch(tx, c, (s) => ({ ...s, currency: cur, prices: list }), 'Licence prices');
  });
}
export async function saveNotifications(tenantId: string, v: { newFindings: boolean; accessChanges: boolean; expiringCredentials: boolean; failedJobs: boolean }): Promise<Result> {
  return act(tenantId, 'admin', async (tx, c) => { const n = z.object({ newFindings: z.boolean(), accessChanges: z.boolean(), expiringCredentials: z.boolean(), failedJobs: z.boolean() }).parse(v); await patch(tx, c, (s) => ({ ...s, notify: n }), 'Notifications'); });
}
export async function saveTiers(tenantId: string, tiers: string[]): Promise<Result> {
  return act(tenantId, 'admin', async (tx, c) => {
    if (c.tenant.mode === 'demo') throw new Refused('Permission tiers only apply to connected tenants.');
    const v = z.array(z.enum(Object.keys(TIERS) as [PermissionTier, ...PermissionTier[]])).parse(tiers);
    await patch(tx, c, (s) => ({ ...s, tiers: [...new Set<PermissionTier>(['core', ...v])] }), `Data collection: ${v.join(', ')}`);
  });
}
export async function saveRetention(tenantId: string, days: string): Promise<Result> {
  return act(tenantId, 'owner', async (tx, c) => {
    const v = days === '' ? undefined : Num(30, 3650, 'Retention').parse(days);
    await patch(tx, c, (s) => ({ ...s, retentionDays: v }), v ? `Retention ${v} days` : 'Retention without limit');
    await forgetChanges(tx, new Date(Date.now() - (v ?? CHANGE_DAYS) * 86_400_000));
    if (v) { const last = await latest(tx); await tx.delete(assessments).where(and(lt(assessments.assessedAt, new Date(Date.now() - v * 86_400_000)), last ? sql`${assessments.id} <> ${last.assessment.id}` : undefined)); }
  });
}
export async function saveSchedule(tenantId: string, cadence: string, enabled: boolean): Promise<Result> {
  return act(tenantId, 'admin', async (tx, c) => {
    const v = z.enum(['daily', 'weekly', 'monthly']).parse(cadence), nextRunAt = nextRun(v, new Date());
    await tx.insert(schedules).values({ tenantId: c.tenant.id, cadence: v, enabled, nextRunAt }).onConflictDoUpdate({ target: schedules.tenantId, set: { cadence: v, enabled, nextRunAt } });
    await audit(tx, entry(c, 'schedule.changed', enabled ? v : 'Off'));
  });
}
export async function retryJob(tenantId: string, id: string): Promise<Result> {
  return act(tenantId, 'analyst', async (tx, c) => {
    if (await activeJob(tx)) throw new Refused('An assessment is already running.');
    const [j] = await tx.update(jobs).set({ status: 'queued', attempts: 0, error: null, progress: 0, runAt: new Date(), finishedAt: null }).where(and(eq(jobs.id, z.uuid().parse(id)), eq(jobs.status, 'failed'))).returning();
    if (!j) throw new Refused('Only failed jobs can be retried.');
    await audit(tx, entry(c, 'assessment.retried'));
  });
}
/** Removes stored assessments, or the whole tenant from Lantern. Nothing changes in Microsoft 365. */
export async function deleteData(tenantId: string, scope: 'assessments' | 'tenant', confirm: string): Promise<Result> {
  let gone = false;
  const r = await act(tenantId, 'owner', async (tx, c) => {
    if (confirm !== c.tenant.name) throw new Refused('Type the tenant name exactly to confirm.');
    if (isDemo() && scope === 'tenant') throw new Refused('Demo tenants cannot be removed. Reset the demo instead.');
    if (await activeJob(tx)) throw new Refused('Wait until the running assessment is done.');
    if (scope === 'assessments') { await tx.delete(assessments); await tx.delete(accessReviews); await tx.delete(accessReviewRounds); await tx.delete(changeLog); await tx.delete(notifications); await saveSettings(tx, c.tenant.id, { ...c.tenant.settings, asked: undefined }); await audit(tx, entry(c, 'data.assessments_deleted')); }
    else gone = true;
  });
  if (!gone) return r;
  const c = await requireTenant(tenantId);
  // The entry is written at workspace level so that it survives the tenant.
  await inWorkspace(await getDb(), c.viewer.workspaceId, async (tx) => { await tx.delete(tenants).where(eq(tenants.id, c.tenant.id)); await audit(tx, { workspaceId: c.viewer.workspaceId, tenantId: null, actor: c.viewer.name, action: 'tenant.removed', detail: c.tenant.name }); });
  redirect('/tenants');
}

/* ---------- Workspace ---------- */
export async function saveWorkspace(name: string, aiEnabled: boolean): Promise<Result> {
  const v = await requireViewer();
  try {
    need(v, 'owner');
    const n = z.string().trim().min(2, 'The name is too short.').max(80).parse(name);
    await inWorkspace(await getDb(), v.workspaceId, async (tx) => { const [w] = await tx.select().from(workspaces); await tx.update(workspaces).set({ name: n, settings: { ...w!.settings, aiEnabled } }).where(eq(workspaces.id, v.workspaceId)); await audit(tx, { workspaceId: v.workspaceId, tenantId: null, actor: v.name, action: 'workspace.changed', detail: `AI ${aiEnabled ? 'on' : 'off'}` }); });
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return { error: e instanceof Refused ? e.message : e instanceof z.ZodError ? e.issues[0]!.message : 'Something went wrong.' }; }
}
export async function setAccess(tenantId: string, userId: string, on: boolean): Promise<Result> {
  return act(tenantId, 'owner', async (tx, c) => {
    if (userId === c.viewer.id && !on) throw new Refused('You cannot remove your own access.');
    const [u] = await tx.select().from(users).where(eq(users.id, z.uuid().parse(userId)));
    if (!u) throw new Refused('Unknown user.');
    if (on) await tx.insert(tenantAccess).values({ workspaceId: c.viewer.workspaceId, tenantId: c.tenant.id, userId: u.id }).onConflictDoNothing();
    else await tx.delete(tenantAccess).where(and(eq(tenantAccess.tenantId, c.tenant.id), eq(tenantAccess.userId, u.id)));
    await audit(tx, entry(c, on ? 'access.granted' : 'access.removed', u.name));
  });
}
export async function resetDemo(): Promise<Result> {
  const v = await requireViewer();
  if (!isDemo() || config().DATABASE_URL) return { error: 'Reset is only available in the local demo.' };
  try { need(v, 'owner'); } catch { return { error: 'This needs the owner role.' }; }
  const db = await getDb(), { DEMO, seedDemo } = await import('./demo');
  await db.delete(workspaces).where(eq(workspaces.id, DEMO.workspaceId));
  await seedDemo(db);
  revalidatePath('/', 'layout');
  return { ok: true };
}
