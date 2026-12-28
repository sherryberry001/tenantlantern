import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { inWorkspace, type Tx, inTenant } from '@/db/client';
import { tenantAccess, tenants, users, workspaces, type Role } from '@/db/schema';
import { config, isDemo } from './config';
import { getDb } from './db';
import { atLeast } from './roles';

/** The cookie holds identifiers only. Role and access are read from the database on every request. */
interface SessionData { userId?: string; workspaceId?: string; issuedAt?: number }
const MAX_AGE = 8 * 60 * 60;
const g = globalThis as typeof globalThis & { __guardianSecret?: string };
const secret = () => config().SESSION_SECRET ?? (g.__guardianSecret ??= randomBytes(32).toString('hex')); // demo only; live mode requires one

export async function session() {
  const secure = config().GUARDIAN_BASE_URL.startsWith('https://');
  return getIronSession<SessionData>(await cookies(), { cookieName: secure ? '__Host-guardian' : 'guardian', password: secret(), ttl: MAX_AGE, cookieOptions: { httpOnly: true, sameSite: 'lax', secure, path: '/' } });
}
export interface Viewer { id: string; name: string; email: string; role: Role; workspaceId: string; workspaceName: string; aiEnabled: boolean; tenants: (typeof tenants.$inferSelect)[] }

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const db = await getDb();
  const s = await session();
  let id = s.userId, workspaceId = s.workspaceId;
  if (isDemo() && (!id || !workspaceId)) { const { DEMO } = await import('./demo'); id = DEMO.people[0]!.id; workspaceId = DEMO.workspaceId; }
  if (!id || !workspaceId) return null;
  if (!isDemo() && (!s.issuedAt || Date.now() - s.issuedAt > MAX_AGE * 1000)) return null;
  return inWorkspace(db, workspaceId, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, id));
    const [w] = await tx.select().from(workspaces);
    if (!u || !w) return null;
    const list = await tx.select({ t: tenants }).from(tenants).innerJoin(tenantAccess, and(eq(tenantAccess.tenantId, tenants.id), eq(tenantAccess.userId, u.id))).orderBy(tenants.name);
    return { id: u.id, name: u.name, email: u.email, role: u.role, workspaceId, workspaceName: w.name, aiEnabled: w.settings.aiEnabled ?? false, tenants: list.map((x) => x.t) };
  });
});
export async function requireViewer(): Promise<Viewer> { return (await getViewer()) ?? redirect('/sign-in'); }

export interface TenantContext { viewer: Viewer; tenant: Viewer['tenants'][number]; run: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The only way request code reaches tenant data. No explicit access gives the same answer as no tenant. */
export async function requireTenant(tenantId: string): Promise<TenantContext> {
  const viewer = await requireViewer();
  const tenant = UUID.test(tenantId) ? viewer.tenants.find((t) => t.id === tenantId) : undefined;
  if (!tenant) notFound();
  const db = await getDb();
  return { viewer, tenant, run: (fn) => inTenant(db, { workspaceId: viewer.workspaceId, tenantId: tenant.id }, fn) };
}
export class Refused extends Error {}
export function need(viewer: Viewer, min: Role) { if (!atLeast(viewer.role, min)) throw new Refused(`This needs a higher role than ${viewer.role}.`); }
