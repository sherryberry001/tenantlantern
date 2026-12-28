import { randomUUID } from 'node:crypto';
import { generateDatasets, PROFILES } from '@guardian/demo';
import { connect, type Connection } from '@/db/client';
import { tenants, users, workspaces } from '@/db/schema';

export const NOW = new Date('2027-01-15T10:00:00Z');
/** In-memory PGlite, or real PostgreSQL when TEST_DATABASE_URL is set. CI runs both. */
export const open = (): Promise<Connection> => connect(process.env.TEST_DATABASE_URL ? { url: process.env.TEST_DATABASE_URL } : {});
/** A workspace of its own for every call, so files can share one PostgreSQL server. */
export async function workspace(c: Connection, tenantCount = 2) {
  const workspaceId = randomUUID();
  await c.db.insert(workspaces).values({ id: workspaceId, name: `Test ${workspaceId}` });
  const [user] = await c.db.insert(users).values({ workspaceId, name: 'Test Person', email: 'person@test.example', role: 'owner' }).returning();
  const list = await c.db.insert(tenants).values(Array.from({ length: tenantCount }, (_, i) => ({ workspaceId, name: `Tenant ${i + 1}`, domain: `t${i + 1}.example`, mode: 'demo' as const }))).returning();
  return { workspaceId, user: user!, tenants: list, scope: (i: number) => ({ workspaceId, tenantId: list[i]!.id }) };
}
export const data = (fixes: string[] = [], at = NOW) => generateDatasets(PROFILES[0]!, at, 6, fixes);
