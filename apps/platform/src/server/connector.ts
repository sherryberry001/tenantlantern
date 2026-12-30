import 'server-only';
import type { Datasets } from '@lantern/core';
import type { tenants } from '@/db/schema';
import { config } from './config';

type Tenant = typeof tenants.$inferSelect;
/**
 * Demo and live never mix. The deployment mode and the tenant mode must agree, and a live failure
 * is stored as a failure. There is no path from here to demo data in a live deployment.
 */
export async function collect(t: Tenant, now: Date, onProgress: (percent: number) => Promise<void>): Promise<Datasets> {
  const mode = config().LANTERN_MODE;
  if (t.mode !== mode) throw new Error(`A ${t.mode} tenant cannot be assessed in ${mode} mode.`);
  if (mode === 'demo') return (await import('./demo')).collectDemo(t, now, onProgress);
  const [{ collectLive, GraphClient, TIERS }, { collectorToken, prepareCollector }] = await Promise.all([import('@lantern/core'), import('./entra')]);
  const { dnsLookup } = await import('./dns');
  const tiers = t.settings.tiers ?? (Object.keys(TIERS) as (keyof typeof TIERS)[]).filter((k) => TIERS[k].defaultOn);
  await prepareCollector(t.entraTenantId!);
  return collectLive(new GraphClient({ getToken: () => collectorToken(t.entraTenantId!) }), tiers, (d, n) => onProgress(Math.round((d / n) * 90)), dnsLookup());
}
