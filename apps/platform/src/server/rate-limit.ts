import 'server-only';

/** Fixed window per key and process. With several instances, add a limit at the gateway as well. */
const g = globalThis as typeof globalThis & { __guardianHits?: Map<string, { n: number; until: number }> };
export function allow(key: string, max: number, windowMs = 60_000, now = Date.now()): boolean {
  const m = (g.__guardianHits ??= new Map());
  if (m.size > 5000) for (const [k, v] of m) if (v.until <= now) m.delete(k);
  const h = m.get(key);
  if (!h || h.until <= now) { m.set(key, { n: 1, until: now + windowMs }); return true; }
  return ++h.n <= max;
}
