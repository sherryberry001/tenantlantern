import 'server-only';
import { Resolver } from 'node:dns/promises';
import type { DnsLookup } from '@lantern/core';

/** Uses the DNS server of the machine. "Does not exist" is an answer. A timeout is not. */
export function dnsLookup(): DnsLookup {
  const r = new Resolver({ timeout: 3000, tries: 2 });
  const none = async <T>(ask: Promise<T[]>): Promise<T[]> => { try { return await ask; } catch (e) { if (['ENOTFOUND', 'ENODATA'].includes((e as NodeJS.ErrnoException).code ?? '')) return []; throw e; } };
  return { txt: async (name) => (await none(r.resolveTxt(name))).map((parts) => parts.join('')), mx: async (name) => (await none(r.resolveMx(name))).map((m) => m.exchange) };
}
