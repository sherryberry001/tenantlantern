import 'server-only';
import type { AccessChanges, ControlResult, Datasets, LastAnswer, ReviewRecord } from '@lantern/core';
import { DEFAULT_SETTINGS } from '@lantern/core';
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { accessReviewRounds, accessReviews, assessments, auditLog, changeLog, jobs, notifications, remediation, remediationEvents, results, schedules, tenants, type TenantSettings } from '@/db/schema';

/* Every function takes a transaction from requireTenant().run or inTenant, so row level security applies. */
export type AssessmentMeta = Omit<typeof assessments.$inferSelect, 'datasets' | 'changeGaps'>;
const meta = { id: assessments.id, tenantId: assessments.tenantId, trigger: assessments.trigger, engineVersion: assessments.engineVersion, scores: assessments.scores, datasetStatus: assessments.datasetStatus, assessedAt: assessments.assessedAt };

export const settingsOf = (s: TenantSettings) => ({ ...DEFAULT_SETTINGS, ...s.assessment });
export const history = (tx: Tx, limit = 60): Promise<AssessmentMeta[]> => tx.select(meta).from(assessments).orderBy(desc(assessments.assessedAt)).limit(limit);
export async function assessment(tx: Tx, id?: string): Promise<AssessmentMeta | null> {
  return (await tx.select(meta).from(assessments).where(id ? eq(assessments.id, id) : undefined).orderBy(desc(assessments.assessedAt)).limit(1))[0] ?? null;
}
export async function resultsOf(tx: Tx, a: AssessmentMeta): Promise<ControlResult[]> {
  const rows = await tx.select().from(results).where(eq(results.assessmentId, a.id)).orderBy(results.controlId);
  return rows.map((r) => ({ controlId: r.controlId, status: r.status, summary: r.summary, evidence: r.evidence, affected: r.affected, assessedAt: a.assessedAt.toISOString() }));
}
export async function datasetsOf(tx: Tx, id: string): Promise<Datasets | null> {
  return (await tx.select({ d: assessments.datasets }).from(assessments).where(eq(assessments.id, id)))[0]?.d ?? null;
}
/** Only the applications, since the whole evidence of a large tenant is many megabytes. */
export async function applicationsOf(tx: Tx, id: string): Promise<Datasets['applications'] | null> {
  return (await tx.select({ d: sql<Datasets['applications'] | null>`${assessments.datasets}->'applications'` }).from(assessments).where(eq(assessments.id, id)))[0]?.d ?? null;
}
export async function latest(tx: Tx) {
  const a = await assessment(tx);
  return a ? { assessment: a, results: await resultsOf(tx, a) } : null;
}
export const workItems = (tx: Tx) => tx.select().from(remediation);
export const events = (tx: Tx, controlId: string) => tx.select().from(remediationEvents).where(eq(remediationEvents.controlId, controlId)).orderBy(desc(remediationEvents.id)).limit(100);
const reviewColumns = <T extends typeof accessReviews | typeof accessReviewRounds>(t: T) => ({ owner: t.owner, ownerName: t.ownerName, sentAt: t.sentAt, dueDate: t.dueDate, answeredAt: t.answeredAt, remove: t.remove, keep: t.keep, unclear: t.unclear, unanswered: t.unanswered });
const toRecord = (r: Omit<ReviewRecord, 'sentAt' | 'answeredAt'> & { sentAt: Date | null; answeredAt: Date | null }): ReviewRecord => ({ ...r, sentAt: r.sentAt?.toISOString() ?? null, answeredAt: r.answeredAt?.toISOString() ?? null });
export const reviews = async (tx: Tx): Promise<ReviewRecord[]> => (await tx.select(reviewColumns(accessReviews)).from(accessReviews)).map(toRecord);
/** Earlier answers from one owner, the latest first. */
export const reviewRounds = async (tx: Tx, owner: string): Promise<ReviewRecord[]> => (await tx.select(reviewColumns(accessReviewRounds)).from(accessReviewRounds).where(eq(accessReviewRounds.owner, owner)).orderBy(desc(accessReviewRounds.answeredAt)).limit(24)).map(toRecord);
/** The last answer from each owner, to compare the next list with. */
export async function lastAnswers(tx: Tx, owners: string[]): Promise<Map<string, LastAnswer>> {
  if (!owners.length) return new Map();
  const old = await tx.selectDistinctOn([accessReviewRounds.owner], { owner: accessReviewRounds.owner, remove: accessReviewRounds.remove, listed: accessReviewRounds.listed }).from(accessReviewRounds).where(inArray(accessReviewRounds.owner, owners)).orderBy(accessReviewRounds.owner, desc(accessReviewRounds.answeredAt));
  const now = await tx.select({ owner: accessReviews.owner, remove: accessReviews.remove, listed: accessReviews.listed }).from(accessReviews).where(and(inArray(accessReviews.owner, owners), isNotNull(accessReviews.answeredAt)));
  return new Map([...old, ...now].map(({ owner, ...x }) => [owner, x]));
}
export type ChangeLogRow = typeof changeLog.$inferSelect;
export interface OpenChanges { total: number; rows: ChangeLogRow[]; /** The latest answers, so that one can be undone. */ lately: ChangeLogRow[] }
/** At most this many per assessment, the most important first. */
export const MAX_SAVED = 2000, CHANGE_DAYS = 365;
const newestFirst = [desc(changeLog.seenAt), asc(changeLog.id)];
export async function saveChanges(tx: Tx, tenantId: string, since: Date, seenAt: Date, found: AccessChanges) {
  const rows = found.changes.slice(0, MAX_SAVED).map((c) => ({ tenantId, seenAt, since, priority: c.priority, what: c.what, who: c.who, detail: c.detail, page: c.page ?? null, start: c.start, logRead: found.log.read, byName: c.by?.who ?? null, byAt: c.by ? new Date(c.by.at) : null, byIds: c.by?.ids ?? [], undo: c.undo ?? null }));
  for (let i = 0; i < rows.length; i += 500) await tx.insert(changeLog).values(rows.slice(i, i + 500));
}
export const savedChanges = (tx: Tx, limit = 5000) => tx.select().from(changeLog).orderBy(...newestFirst).limit(limit);
export const changesSince = (tx: Tx, from: Date, limit: number) => tx.select().from(changeLog).where(gte(changeLog.seenAt, from)).orderBy(...newestFirst).limit(limit);
/** The assessments from a date on, oldest first, with what could not be compared in each. */
export async function comparisons(tx: Tx, from: Date): Promise<{ at: string; previous: string | null; gaps: string[] | null }[]> {
  const cols = { at: assessments.assessedAt, gaps: assessments.changeGaps }, [before] = await tx.select(cols).from(assessments).where(lt(assessments.assessedAt, from)).orderBy(desc(assessments.assessedAt)).limit(1);
  const rows = await tx.select(cols).from(assessments).where(gte(assessments.assessedAt, from)).orderBy(asc(assessments.assessedAt));
  return rows.map((r, i) => ({ at: r.at.toISOString(), previous: (rows[i - 1] ?? before)?.at.toISOString() ?? null, gaps: r.gaps }));
}
export const forgetChanges = (tx: Tx, before: Date) => tx.delete(changeLog).where(lt(changeLog.seenAt, before));
/** Changes with high priority that nobody has settled. */
export async function openChanges(tx: Tx, limit = 10): Promise<OpenChanges> {
  const open = and(inArray(changeLog.priority, ['critical', 'high']), or(isNull(changeLog.answer), eq(changeLog.answer, 'look')));
  const [n] = await tx.select({ n: count() }).from(changeLog).where(open);
  return { total: n!.n, rows: await tx.select().from(changeLog).where(open).orderBy(...newestFirst).limit(limit), lately: await tx.select().from(changeLog).where(and(isNotNull(changeLog.answeredAt), inArray(changeLog.answer, ['expected', 'settled']))).orderBy(desc(changeLog.answeredAt), desc(changeLog.id)).limit(5) };
}
/** Changes with high priority where nobody has said anything yet. */
export const unanswered = (tx: Tx, limit = 500) => tx.select().from(changeLog).where(and(inArray(changeLog.priority, ['critical', 'high']), isNull(changeLog.answer))).orderBy(...newestFirst).limit(limit);
/** The same change, in the evidence and in the saved list. */
export const changeKey = (c: { what: string; who: string; detail: string }) => JSON.stringify([c.what, c.who, c.detail]);
/** Changes from one assessment that someone has said were meant or are put right. */
export const settledChanges = async (tx: Tx, seenAt: Date) => new Set((await tx.select().from(changeLog).where(and(eq(changeLog.seenAt, seenAt), inArray(changeLog.answer, ['expected', 'settled'])))).map(changeKey));
export const recentNotifications = (tx: Tx) => tx.select().from(notifications).orderBy(desc(notifications.id)).limit(20);
export const unreadCount = async (tx: Tx) => (await tx.select({ n: count() }).from(notifications).where(isNull(notifications.readAt)))[0]!.n;
export const jobHistory = (tx: Tx) => tx.select().from(jobs).orderBy(desc(jobs.createdAt)).limit(30);
export const job = async (tx: Tx, id: string) => (await tx.select().from(jobs).where(eq(jobs.id, id)))[0] ?? null;
export const activeJob = async (tx: Tx) => (await tx.select().from(jobs).where(sql`${jobs.status} in ('queued', 'running')`).limit(1))[0] ?? null;
export const schedule = async (tx: Tx) => (await tx.select().from(schedules))[0] ?? null;
export const auditEntries = (tx: Tx, limit = 500) => tx.select().from(auditLog).orderBy(desc(auditLog.id)).limit(limit);
export const audit = (tx: Tx, e: { workspaceId: string; tenantId: string | null; actor: string; action: string; detail?: string }) => tx.insert(auditLog).values({ ...e, detail: (e.detail ?? '').slice(0, 500) });
export const notify = (tx: Tx, e: { tenantId: string; kind: string; title: string; body: string; href: string }) => tx.insert(notifications).values(e);
export const saveSettings = (tx: Tx, tenantId: string, settings: TenantSettings) => tx.update(tenants).set({ settings }).where(and(eq(tenants.id, tenantId)));
