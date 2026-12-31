import { dmarcState, mailReview, DMARC_RANK, spfState, SPF_LIMIT } from './mail-domains';
import { mailUndo, type Undo } from './undo';
import type { Datasets, MailDomain, Severity } from './types';

export interface MailChange { priority: Severity; what: string; who: string; detail: string; undo?: Undo }
const some = (xs: string[]) => xs.slice(0, 4).join(', ') + (xs.length > 4 ? ` and ${xs.length - 4} more` : '');
/** Everyone that the record lets send. Order, case and a plus sign in front mean nothing. */
const senders = (d: MailDomain) => [...new Set(d.spf.flatMap((s) => s.trim().split(/\s+/).slice(1)).map((t) => t.replace(/^\+/, '').toLowerCase()).filter((t) => !/^[-~?]/.test(t) && t !== 'all' && !t.startsWith('exp=')))];
const reports = (d: MailDomain) => (/(?:^|;)\s*rua\s*=\s*([^;]*)/i.exec(d.dmarc?.record ?? '')?.[1] ?? '').split(',').map((a) => a.trim().replace(/^mailto:/i, '').toLowerCase()).filter(Boolean).sort();
/** The record without the report addresses, which are compared on their own. */
const tidy = (record: string) => record.split(';').map((t) => t.replace(/\s+/g, '').toLowerCase()).filter((t) => t && !t.startsWith('rua=')).sort().join(';');

function compare(o: MailDomain, d: MailDomain, listed: Set<string>): MailChange[] {
  const out: MailChange[] = [], add = (priority: Severity, what: string, detail: string, part?: 'mx' | 'dmarc' | 'spf') => out.push({ priority, what, who: d.domain, detail, ...(part && priority === 'high' ? { undo: mailUndo(o, part) } : {}) });
  const more = d.mx.filter((m) => !o.mx.includes(m)), less = o.mx.filter((m) => !d.mx.includes(m));
  if (!o.mx.length && more.length) add('medium', 'Starts to receive mail', `At ${some(more)}`);
  else if (less.length && !d.mx.length) add('high', 'No longer receives mail', `Was at ${some(less)}`, 'mx');
  else if (more.length && less.length === o.mx.length) add('high', 'Mail goes somewhere else', `From ${some(less)} to ${some(more)}`, 'mx');
  else if (more.length) add('high', 'New mail server', `${some(more)}, next to ${some(d.mx.filter((m) => o.mx.includes(m)))}`, 'mx');
  else if (less.length) add('low', 'Mail server removed', some(less));

  // Domains that share the record of a domain above them would only repeat it.
  const shared = d.dmarc && o.dmarc?.on === d.dmarc.on && d.dmarc.on !== d.domain && listed.has(d.dmarc.on), x = dmarcState(o), y = dmarcState(d);
  if (!shared) {
    if (x !== y) add(DMARC_RANK.indexOf(y) < DMARC_RANK.indexOf(x) ? 'high' : 'low', DMARC_RANK.indexOf(y) < DMARC_RANK.indexOf(x) ? 'Weaker against fake mail' : 'Better against fake mail', `DMARC went from "${x}" to "${y}"`, 'dmarc');
    const a = reports(o), b = reports(d), moved = o.dmarc && d.dmarc && a.join() !== b.join();
    if (moved) add('medium', 'DMARC reports changed address', `From ${some(a) || 'nobody'} to ${some(b) || 'nobody'}`);
    else if (x === y && o.dmarc && d.dmarc && tidy(o.dmarc.record) !== tidy(d.dmarc.record)) add('low', 'DMARC record changed', `Is now ${d.dmarc.record}`);
  }

  const fine = (m: MailDomain) => ['OK', 'Not needed'].includes(spfState(m)), was = senders(o), is = senders(d), fresh = is.filter((s) => !was.includes(s)), gone = was.filter((s) => !is.includes(s));
  if (fine(o) && !fine(d)) add('high', 'SPF stopped working', !d.spf.length ? 'The record is gone' : d.spf.length > 1 ? `There are ${d.spf.length} records, and receivers then ignore all of them` : (d.spfLookups ?? 0) > SPF_LIMIT ? `It needs ${d.spfLookups} DNS lookups, and receivers stop at ${SPF_LIMIT}` : 'The record no longer says no to anyone', 'spf');
  else if (!fine(o) && fine(d)) add('low', 'SPF works now', d.spf[0] ?? 'Not needed for a domain without mail');
  if (o.spf.length && fresh.length) add('medium', 'New sender allowed', `Can send mail as this domain: ${some(fresh)}`);
  if (d.spf.length && gone.length) add('low', 'Sender no longer allowed', some(gone));

  if (o.dkim.length && !d.dkim.length) add('medium', 'DKIM key is gone', 'Receivers can no longer check the signature from Microsoft 365');
  if (!o.dkim.length && d.dkim.length) add('low', 'DKIM key published', 'For mail from Microsoft 365');
  return out;
}

/** What is different in DNS for the domains. Domains are only called new or removed when the list they are missing from is complete. */
export function mailChanges(before: MailDomain[], after: Datasets, canAdd: boolean, canRemove: boolean): MailChange[] {
  const now = after.mailDomains.data ?? [], was = new Map(before.map((d) => [d.domain, d])), listed = new Set(now.map((d) => d.domain)), note = new Map(mailReview(after)?.rows.map((r) => [r.domain, r.note]));
  return [
    ...now.flatMap((d): MailChange[] => { const o = was.get(d.domain); return o ? compare(o, d, listed) : canAdd ? [{ priority: 'medium', what: 'New domain', who: d.domain, detail: note.get(d.domain) ?? '' }] : []; }),
    ...(canRemove ? before.filter((d) => !listed.has(d.domain)).map((d): MailChange => ({ priority: 'low', what: 'Domain removed', who: d.domain, detail: d.mx.length ? `Received mail at ${some(d.mx)}` : 'Did not receive mail' })) : []),
  ];
}
