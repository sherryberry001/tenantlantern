import 'server-only';
import { connect, type Connection, type Db } from '@/db/client';
import { config, isDemo } from './config';

/** One connection per process, also across Next.js bundles. PGlite must never be opened twice. */
const g = globalThis as typeof globalThis & { __guardianDb?: Promise<Connection> };
export async function getDb(): Promise<Db> {
  g.__guardianDb ??= (async () => {
    const c = await connect(config().DATABASE_URL ? { url: config().DATABASE_URL } : { dir: config().GUARDIAN_DATA_DIR });
    if (isDemo()) await (await import('./demo')).seedDemo(c.db);
    return c;
  })().catch((e) => { g.__guardianDb = undefined; throw e; });
  return (await g.__guardianDb).db;
}
