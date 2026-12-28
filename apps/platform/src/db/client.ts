import 'server-only';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface Connection { db: Db; close: () => Promise<void> }
interface RawConnection extends Connection { exec: (sql: string) => Promise<void> }

function migrationsDir() {
  const found = [join(process.cwd(), 'src/db/migrations'), join(process.cwd(), 'apps/platform/src/db/migrations')].find(existsSync);
  if (!found) throw new Error('Migration files not found.');
  return found;
}
async function migrate(c: RawConnection) {
  await c.exec('create table if not exists guardian_migrations (name text primary key, applied_at timestamptz not null default now())');
  const dir = migrationsDir();
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const body = readFileSync(join(dir, name), 'utf8');
    // The lock makes parallel instances wait. The check runs inside it, so a file is applied once.
    await c.exec(`do $outer$ begin
      perform pg_advisory_xact_lock(727274);
      if not exists (select from guardian_migrations where name = '${name}') then
        execute $body$${body}$body$;
        insert into guardian_migrations (name) values ('${name}');
      end if;
    end $outer$;`);
  }
}

/** With a URL: PostgreSQL. Without: embedded PGlite in a folder, or in memory for tests. */
export async function connect(o: { url?: string; dir?: string } = {}): Promise<Connection> {
  let c: RawConnection;
  if (o.url) {
    const [{ default: pg }, { drizzle }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres')]);
    const pool = new pg.Pool({ connectionString: o.url, max: 10 });
    c = { db: drizzle(pool, { schema }) as unknown as Db, close: () => pool.end(), exec: async (q) => { await pool.query(q); } };
  } else {
    const [{ PGlite }, { drizzle }] = await Promise.all([import('@electric-sql/pglite'), import('drizzle-orm/pglite')]);
    if (o.dir) mkdirSync(o.dir, { recursive: true });
    const lite = await PGlite.create(o.dir);
    c = { db: drizzle(lite, { schema }) as unknown as Db, close: () => lite.close(), exec: async (q) => { await lite.exec(q); } };
  }
  await migrate(c);
  return c;
}

/** Row level security applies to everything inside. Both settings end with the transaction. */
async function scoped<T>(db: Db, workspaceId: string, tenantId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.workspace_id', ${workspaceId}, true), set_config('app.tenant_id', ${tenantId ?? ''}, true)`);
    await tx.execute(sql`set local role guardian_app`);
    return fn(tx);
  });
}
export const inWorkspace = <T>(db: Db, workspaceId: string, fn: (tx: Tx) => Promise<T>) => scoped(db, workspaceId, null, fn);
export const inTenant = <T>(db: Db, scope: { workspaceId: string; tenantId: string }, fn: (tx: Tx) => Promise<T>) => scoped(db, scope.workspaceId, scope.tenantId, fn);
