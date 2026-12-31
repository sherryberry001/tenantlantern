import type { AccountKind, Asked, AssessmentScores, AssessmentSettings, ControlResult, DatasetKey, Datasets, DatasetStatus, Lang, PermissionTier, PriceList, Severity, Undo } from '@lantern/core';
import { bigint, boolean, date, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const ts = (n: string) => timestamp(n, { withTimezone: true, mode: 'date' });
const serial = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity();

export type Role = 'owner' | 'admin' | 'analyst' | 'viewer';
export type WorkStatus = 'open' | 'in_progress' | 'awaiting_approval' | 'approved' | 'resolved' | 'risk_accepted' | 'false_positive';
export type Cadence = 'daily' | 'weekly' | 'monthly';
export interface TenantSettings {
  assessment?: Partial<AssessmentSettings>;
  prices?: PriceList;
  currency?: string;
  tiers?: PermissionTier[];
  retentionDays?: number;
  notify?: { newFindings?: boolean; expiringCredentials?: boolean; failedJobs?: boolean; accessChanges?: boolean };
  /** For the texts someone sends to others. The app itself is in English. */
  messageLanguage?: Lang;
  /** How many months an answer in an access review lasts. Missing means that reviews are not repeated. */
  reviewMonths?: number;
  /** Who has been asked under Who to ask. User id, or group: and the subject. */
  asked?: Record<string, Asked>;
  /** What someone has said that an account is for. User id to kind. */
  accountKinds?: Record<string, AccountKind>;
  /** Demo tenants only: controls the visitor has fixed in the simulated environment. */
  demoFixes?: string[];
}
export interface WorkspaceSettings { aiEnabled?: boolean }

export const workspaces = pgTable('workspaces', { id: uuid('id').primaryKey().defaultRandom(), name: text('name').notNull(), settings: jsonb('settings').$type<WorkspaceSettings>().notNull().default({}), createdAt: ts('created_at').notNull().defaultNow() });
export const users = pgTable('users', { id: uuid('id').primaryKey().defaultRandom(), workspaceId: uuid('workspace_id').notNull(), entraTenantId: uuid('entra_tenant_id'), entraObjectId: uuid('entra_object_id'), name: text('name').notNull(), email: text('email').notNull(), role: text('role').$type<Role>().notNull(), createdAt: ts('created_at').notNull().defaultNow() });
export const tenants = pgTable('tenants', { id: uuid('id').primaryKey().defaultRandom(), workspaceId: uuid('workspace_id').notNull(), name: text('name').notNull(), domain: text('domain').notNull(), entraTenantId: uuid('entra_tenant_id'), mode: text('mode').$type<'demo' | 'live'>().notNull(), settings: jsonb('settings').$type<TenantSettings>().notNull().default({}), createdAt: ts('created_at').notNull().defaultNow() });
export const tenantAccess = pgTable('tenant_access', { workspaceId: uuid('workspace_id').notNull(), tenantId: uuid('tenant_id').notNull(), userId: uuid('user_id').notNull() }, (t) => [primaryKey({ columns: [t.tenantId, t.userId] })]);
export const assessments = pgTable('assessments', { id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull(), trigger: text('trigger').$type<'manual' | 'scheduled' | 'seed'>().notNull(), engineVersion: text('engine_version').notNull(), scores: jsonb('scores').$type<AssessmentScores>().notNull(), datasetStatus: jsonb('dataset_status').$type<Record<DatasetKey, { status: DatasetStatus; detail?: string; collectedAt: string }>>().notNull(), datasets: jsonb('datasets').$type<Datasets>(), changeGaps: jsonb('change_gaps').$type<string[]>(), assessedAt: ts('assessed_at').notNull() });
export const results = pgTable('results', { tenantId: uuid('tenant_id').notNull(), assessmentId: uuid('assessment_id').notNull(), controlId: text('control_id').notNull(), status: text('status').$type<ControlResult['status']>().notNull(), summary: text('summary').notNull(), evidence: jsonb('evidence').$type<ControlResult['evidence']>().notNull(), affected: jsonb('affected').$type<ControlResult['affected']>().notNull() }, (t) => [primaryKey({ columns: [t.assessmentId, t.controlId] })]);
export const remediation = pgTable('remediation', { id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull(), controlId: text('control_id').notNull(), status: text('status').$type<WorkStatus>().notNull().default('open'), assigneeId: uuid('assignee_id'), dueDate: date('due_date'), requestedBy: uuid('requested_by'), acceptedUntil: date('accepted_until'), updatedAt: ts('updated_at').notNull().defaultNow() });
export const remediationEvents = pgTable('remediation_events', { id: serial(), tenantId: uuid('tenant_id').notNull(), controlId: text('control_id').notNull(), actor: text('actor').notNull(), kind: text('kind').notNull(), body: text('body').notNull(), createdAt: ts('created_at').notNull().defaultNow() });
export const notifications = pgTable('notifications', { id: serial(), tenantId: uuid('tenant_id').notNull(), kind: text('kind').notNull(), title: text('title').notNull(), body: text('body').notNull(), href: text('href').notNull(), readAt: ts('read_at'), createdAt: ts('created_at').notNull().defaultNow() });
export const accessReviews = pgTable('access_reviews', { tenantId: uuid('tenant_id').notNull(), owner: text('owner').notNull(), ownerName: text('owner_name').notNull(), sentAt: ts('sent_at'), dueDate: date('due_date'), answeredAt: ts('answered_at'), remove: jsonb('remove').$type<string[]>().notNull().default([]), keep: integer('keep').notNull().default(0), unclear: integer('unclear').notNull().default(0), unanswered: integer('unanswered').notNull().default(0), listed: jsonb('listed').$type<string[]>(), updatedAt: ts('updated_at').notNull().defaultNow() }, (t) => [primaryKey({ columns: [t.tenantId, t.owner] })]);
/** Earlier answers from the same owner. */
export const accessReviewRounds = pgTable('access_review_rounds', { tenantId: uuid('tenant_id').notNull(), owner: text('owner').notNull(), ownerName: text('owner_name').notNull(), sentAt: ts('sent_at'), dueDate: date('due_date'), answeredAt: ts('answered_at').notNull(), remove: jsonb('remove').$type<string[]>().notNull().default([]), keep: integer('keep').notNull().default(0), unclear: integer('unclear').notNull().default(0), unanswered: integer('unanswered').notNull().default(0), listed: jsonb('listed').$type<string[]>() }, (t) => [primaryKey({ columns: [t.tenantId, t.owner, t.answeredAt] })]);
export const changeLog = pgTable('change_log', { id: serial(), tenantId: uuid('tenant_id').notNull(), seenAt: ts('seen_at').notNull(), since: ts('since').notNull(), priority: text('priority').$type<Severity>().notNull(), what: text('what').notNull(), who: text('who').notNull(), detail: text('detail').notNull(), page: text('page'), start: text('start'), logRead: boolean('log_read').notNull().default(false), byName: text('by_name'), byAt: ts('by_at'), byIds: jsonb('by_ids').$type<string[]>().notNull().default([]), undo: jsonb('undo').$type<Undo>(), answer: text('answer').$type<'expected' | 'look' | 'settled'>(), answeredBy: text('answered_by'), answeredAt: ts('answered_at'), note: text('note').notNull().default('') });
export const schedules = pgTable('schedules', { tenantId: uuid('tenant_id').primaryKey(), cadence: text('cadence').$type<Cadence>().notNull(), enabled: boolean('enabled').notNull().default(true), nextRunAt: ts('next_run_at').notNull(), lastRunAt: ts('last_run_at') });
export const jobs = pgTable('jobs', { id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull(), trigger: text('trigger').$type<'manual' | 'scheduled'>().notNull(), status: text('status').$type<'queued' | 'running' | 'succeeded' | 'failed'>().notNull().default('queued'), progress: integer('progress').notNull().default(0), attempts: integer('attempts').notNull().default(0), maxAttempts: integer('max_attempts').notNull().default(3), error: text('error'), assessmentId: uuid('assessment_id'), runAt: ts('run_at').notNull().defaultNow(), createdAt: ts('created_at').notNull().defaultNow(), heartbeatAt: ts('heartbeat_at'), finishedAt: ts('finished_at') });
export const auditLog = pgTable('audit_log', { id: serial(), workspaceId: uuid('workspace_id').notNull(), tenantId: uuid('tenant_id'), actor: text('actor').notNull(), action: text('action').notNull(), detail: text('detail').notNull().default(''), createdAt: ts('created_at').notNull().defaultNow() });
export const loginStates = pgTable('login_states', { stateHash: text('state_hash').primaryKey(), payload: jsonb('payload').$type<Record<string, string>>().notNull(), expiresAt: ts('expires_at').notNull() });
