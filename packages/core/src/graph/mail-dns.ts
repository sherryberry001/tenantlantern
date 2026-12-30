import type { MailDomain } from '../types';
import { mapLimit } from './client';

/** Public DNS, given by the server so that this package stays free from Node. No record is an empty list. A failed lookup throws. */
export interface DnsLookup { txt(name: string): Promise<string[]>; mx(name: string): Promise<string[]> }

const MAX_DOMAINS = 200, MAX_LOOKUPS = 25;
const isSpf = (t: string) => /^v=spf1(\s|$)/i.test(t.trim()), isDmarc = (t: string) => /^v=DMARC1\s*(;|$)/i.test(t.trim());

/** Counts lookups the way a receiver does, through every include. Stops a little above the limit of ten. */
async function lookups(record: string, dns: DnsLookup): Promise<number> {
  let count = 0;
  const walk = async (text: string): Promise<void> => {
    for (const raw of text.trim().split(/\s+/).slice(1)) {
      if (count >= MAX_LOOKUPS) return;
      const term = raw.replace(/^[+\-~?]/, '').toLowerCase(), next = /^(?:include:|redirect=)(.+)$/.exec(term)?.[1];
      if (!next && !/^(a|mx|ptr|exists)([:/]|$)/.test(term)) continue;
      count++;
      if (next && !next.includes('%')) { const inner = (await dns.txt(next)).find(isSpf); if (inner) await walk(inner); }
    }
  };
  await walk(record); return count;
}

/** The record on the domain itself, or on the closest domain above it. */
async function dmarcOf(domain: string, dns: DnsLookup): Promise<MailDomain['dmarc']> {
  for (let parts = domain.split('.'); parts.length >= 2; parts = parts.slice(1)) {
    const on = parts.join('.'), found = (await dns.txt(`_dmarc.${on}`)).filter(isDmarc);
    // Receivers ignore DMARC when there is more than one record.
    if (found.length === 1) return { record: found[0]!.trim(), on };
    if (found.length > 1) return null;
  }
  return null;
}

export async function readMailDomains(names: string[], dns: DnsLookup): Promise<{ data: MailDomain[]; partial?: string }> {
  const own = [...new Set(names)].filter((d) => !/(^|\.)onmicrosoft\.(com|us)$|\.partner\.onmschina\.cn$/.test(d)), failed: string[] = [];
  const data = (await mapLimit(own.slice(0, MAX_DOMAINS), 4, async (domain): Promise<MailDomain | null> => {
    try {
      const [mx, txt, dmarc, ...keys] = await Promise.all([dns.mx(domain), dns.txt(domain), dmarcOf(domain, dns), ...['selector1', 'selector2'].map((s) => dns.txt(`${s}._domainkey.${domain}`))]);
      const spf = txt.filter(isSpf).map((t) => t.trim());
      return {
        domain, mx: mx.map((m) => m.toLowerCase().replace(/\.$/, '')).filter(Boolean), spf, dmarc,
        spfLookups: spf.length === 1 ? await lookups(spf[0]!, dns).catch(() => null) : null,
        // An empty p= means that the key was withdrawn.
        dkim: ['selector1', 'selector2'].filter((_, i) => keys[i]!.some((k) => /(^|;)\s*p=[^;\s]/.test(k))),
      };
    } catch { failed.push(domain); return null; }
  })).filter((d) => d !== null);
  if (own.length && !data.length) throw new Error('DNS did not answer.');
  const cut = own.length > MAX_DOMAINS ? `Only the first ${MAX_DOMAINS} domains were read` : null, miss = failed.length ? `DNS did not answer for ${failed.length} ${failed.length === 1 ? 'domain' : 'domains'}` : null;
  return { data, partial: [cut, miss].filter(Boolean).join('. ') || undefined };
}
