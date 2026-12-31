import type { Datasets, MailDomain } from './types';

const MS_MX = /(\.mail\.protection\.(outlook\.com|office365\.us|partner\.outlook\.cn)|\.mx\.microsoft)$/, MS_SPF = /include:spf\.protection\.(outlook\.com|office365\.us|partner\.outlook\.cn)/i;
/** Receivers give up after this many. */
export const SPF_LIMIT = 10;
export const usesMicrosoft = (d: MailDomain) => d.mx.some((m) => MS_MX.test(m)) || d.spf.some((s) => MS_SPF.test(s));
/** Nothing suggests that the domain receives or sends mail. */
export const isParked = (d: MailDomain) => !d.mx.length && d.spf.every((s) => /^v=spf1\s+-all$/i.test(s));

export type DmarcState = 'Stops fakes' | 'Partly' | 'Only watches' | 'Missing';
/** From weak to strong. */
export const DMARC_RANK: DmarcState[] = ['Missing', 'Only watches', 'Partly', 'Stops fakes'];
export function dmarcState(d: MailDomain): DmarcState {
  if (!d.dmarc) return 'Missing';
  const tags = new Map(d.dmarc.record.split(';').map((t) => { const [k = '', v = ''] = t.split('='); return [k.trim().toLowerCase(), v.trim().toLowerCase()] as const; }));
  const policy = (d.dmarc.on !== d.domain && tags.get('sp')) || tags.get('p');
  if (policy !== 'quarantine' && policy !== 'reject') return policy === 'none' ? 'Only watches' : 'Missing';
  return tags.get('t') === 'y' || (tags.has('pct') && Number(tags.get('pct')) < 100) ? 'Partly' : 'Stops fakes';
}
export type SpfState = 'OK' | 'Not needed' | 'Missing' | 'Broken' | 'Open';
export function spfState(d: MailDomain): SpfState {
  if (!d.spf.length) return isParked(d) && dmarcState(d) === 'Stops fakes' ? 'Not needed' : 'Missing';
  if (d.spf.length > 1 || (d.spfLookups ?? 0) > SPF_LIMIT) return 'Broken';
  const all = /(?:^|\s)([+\-~?]?)all(?=\s|$)/i.exec(d.spf[0]!)?.[1];
  return all === '-' || all === '~' || (all === undefined && /\sredirect=/i.test(d.spf[0]!)) ? 'OK' : 'Open';
}
export type DkimState = 'Published' | 'Missing' | 'Not needed' | 'Not Microsoft';
export const dkimState = (d: MailDomain): DkimState => (d.dkim.length ? 'Published' : isParked(d) ? 'Not needed' : usesMicrosoft(d) ? 'Missing' : 'Not Microsoft');

export interface DnsStep { domain: string; what: 'Add' | 'Change' | 'Look up'; type: 'TXT' | 'CNAME'; name: string; value: string; why: string }
export interface MailReviewRow { domain: string; mail: 'Microsoft 365' | 'Another service' | 'No mail'; spf: SpfState; dkim: DkimState; dmarc: DmarcState; /** The most important thing, in words. */ note: string }
export interface MailReview { rows: MailReviewRow[]; steps: DnsStep[]; /** Domains where fakes are not stopped. */ open: number }

/** Each verified domain, and the records to publish. null when DNS was not read. */
export function mailReview(d: Datasets): MailReview | null {
  // Assessments from before 0.26 have no mailDomains at all.
  const x = d.mailDomains as Datasets['mailDomains'] | undefined, list = x && ['ok', 'partial'].includes(x.status) ? x.data : null; if (!list) return null;
  const steps: DnsStep[] = [];
  const rows = list.map((m): MailReviewRow => {
    const spf = spfState(m), dkim = dkimState(m), dmarc = dmarcState(m), parked = isParked(m), add = (s: Omit<DnsStep, 'domain'>) => steps.push({ domain: m.domain, ...s });
    if (spf === 'Missing') add({ what: 'Add', type: 'TXT', name: m.domain, value: parked ? 'v=spf1 -all' : usesMicrosoft(m) ? 'v=spf1 include:spf.protection.outlook.com -all' : 'v=spf1 include:<your mail service> -all', why: parked ? 'Says that nobody sends mail from this domain' : 'Lists who may send. Add every other service that sends for you before you publish it' });
    if (spf === 'Broken') add({ what: 'Change', type: 'TXT', name: m.domain, value: m.spf.join('  |  '), why: m.spf.length > 1 ? `There are ${m.spf.length} SPF records, and receivers then ignore all of them. Join them into one` : `It needs ${m.spfLookups} DNS lookups, and receivers stop at ${SPF_LIMIT}. Remove services you no longer use` });
    if (spf === 'Open') { const now = m.spf[0]!; add({ what: 'Change', type: 'TXT', name: m.domain, value: /(^|\s)[+?]?all(?=\s|$)/i.test(now) ? now.replace(/(^|\s)[+?]?all(?=\s|$)/i, '$1-all') : `${now} -all`, why: 'The record does not say no to anyone. Check that every sender is in it first' }); }
    if (dkim === 'Missing') for (const s of ['selector1', 'selector2']) add({ what: 'Look up', type: 'CNAME', name: `${s}._domainkey.${m.domain}`, value: `(Get-DkimSigningConfig -Identity ${m.domain}).${s === 'selector1' ? 'Selector1CNAME' : 'Selector2CNAME'}`, why: 'Exchange Online PowerShell gives you the value. Then turn on DKIM for the domain in Defender' });
    const own = m.dmarc?.on === m.domain;
    if (dmarc === 'Missing') add({ what: m.dmarc && own ? 'Change' : 'Add', type: 'TXT', name: `_dmarc.${m.domain}`, value: parked ? 'v=DMARC1; p=reject' : `v=DMARC1; p=none; rua=mailto:dmarc@${m.domain}`, why: parked ? 'Tells receivers to refuse all mail from this domain' : 'Starts by watching, and stops nothing. Create the mailbox for the reports, and tighten it when they look right' });
    if (dmarc === 'Only watches' || dmarc === 'Partly') {
      const r = m.dmarc!.record, value = parked ? 'v=DMARC1; p=reject' : !own ? 'v=DMARC1; p=quarantine' : dmarc === 'Partly' ? r.replace(/;\s*(pct=\d+|t=y)/gi, '') : r.replace(/([;\s])p\s*=\s*none/i, '$1p=quarantine');
      add({ what: own ? 'Change' : 'Add', type: 'TXT', name: `_dmarc.${m.domain}`, value, why: parked ? 'No mail is sent from here, so all of it can be refused' : 'When the reports show that your own mail passes. After that, p=reject' });
    }
    const note = dmarc === 'Missing' ? 'Anyone can send mail that looks like it comes from here' : dmarc === 'Only watches' ? 'Fake mail is reported, but still delivered' : spf === 'Broken' ? 'The SPF record does not work' : dkim === 'Missing' ? 'Your own mail can be stopped when someone forwards it' : dmarc === 'Partly' ? 'Only some of the fake mail is stopped' : spf === 'Missing' || spf === 'Open' ? 'SPF does not say who may send' : m.dmarc!.on !== m.domain ? `Protected by the record on ${m.dmarc!.on}` : 'Fake mail is stopped';
    return { domain: m.domain, mail: m.mx.some((s) => MS_MX.test(s)) ? 'Microsoft 365' : m.mx.length ? 'Another service' : 'No mail', spf, dkim, dmarc, note };
  });
  const rank: DmarcState[] = ['Missing', 'Only watches', 'Partly', 'Stops fakes'];
  rows.sort((a, b) => rank.indexOf(a.dmarc) - rank.indexOf(b.dmarc) || Number(a.mail === 'No mail') - Number(b.mail === 'No mail') || a.domain.localeCompare(b.domain));
  const at = new Map(rows.map((r, i) => [r.domain, i]));
  return { rows, steps: steps.sort((a, b) => at.get(a.domain)! - at.get(b.domain)!), open: rows.filter((r) => r.dmarc !== 'Stops fakes').length };
}
/** The records as a text for whoever runs DNS. */
export const dnsText = (steps: DnsStep[]) => [...new Set(steps.map((s) => s.domain))].map((d) => [`${d}`, '', ...steps.filter((s) => s.domain === d).flatMap((s) => [`${s.what}: ${s.type} ${s.name}`, `  ${s.value}`, `  ${s.why}.`, ''])].join('\n')).join('\n');
