import { dkimState, dmarcState, isParked, spfState, usesMicrosoft } from '../mail-domains';
import type { EntityRef, MailDomain } from '../types';
import { define, learn, n, outcome } from './helpers';

const frameworks = [{ framework: 'NIST-CSF-2.0' as const, ref: 'PR.DS-02' }, { framework: 'ISO-27001-2022' as const, ref: 'A.5.14' }];
const ref = (d: MailDomain, detail: string): EntityRef => ({ type: 'tenant', id: d.domain, name: d.domain, detail });
const guide = (what: string, page: string) => ({ title: `Set up ${what} for your domains`, url: learn(`defender-office-365/email-authentication-${page}-configure`) });

export const emailControls = [
  define({
    id: 'EM-001', title: 'SPF says who may send your mail', category: 'email', severity: 'medium',
    description: 'Checks that every domain has one working SPF record that says no to other senders.',
    rationale: 'Without it, receivers cannot tell your mail servers from those of anyone else.',
    datasets: ['mailDomains'],
    remediation: {
      summary: 'Publish one SPF record for each domain.',
      steps: ['List every service that sends mail for you, such as newsletters and invoices.', 'Put them in one TXT record that ends with -all.', 'For a domain without mail, publish v=spf1 -all.'],
      impact: 'Mail from a service that you forgot can end up as junk.', effort: 'low',
    },
    references: [guide('SPF', 'spf')], frameworks,
    evaluate({ data }) {
      const all = data.mailDomains, hits = all.flatMap((d) => { const s = spfState(d); return s === 'OK' || s === 'Not needed' ? [] : [{ d, s }]; });
      const evidence = [{ dataset: 'mailDomains' as const, label: 'Domains', value: all.length }, { dataset: 'mailDomains' as const, label: 'Without a working SPF record', value: hits.length }];
      if (!all.length) return outcome('NOT_APPLICABLE', 'The tenant has no domains of its own.', evidence);
      if (!hits.length) return outcome('PASS', 'Every domain says who may send its mail.', evidence);
      const words = { Missing: 'No SPF record', Broken: 'More than one record, or too many lookups', Open: 'The record lets anyone send' };
      return outcome(hits.every((h) => isParked(h.d)) ? 'WARNING' : 'FAIL', `${n(hits.length, 'domain has', 'domains have')} no working SPF record.`, evidence, hits.map(({ d, s }) => ref(d, words[s])));
    },
  }),
  define({
    id: 'EM-002', title: 'Mail is signed with DKIM', category: 'email', severity: 'medium',
    description: 'Checks that domains which use Microsoft 365 for mail have a DKIM key in DNS. Keys for other services are not checked.',
    rationale: 'A signature survives forwarding, which SPF does not. Microsoft does not sign mail from your own domains until you set it up.',
    datasets: ['mailDomains'],
    remediation: {
      summary: 'Publish the two DKIM records for each domain, and turn on signing.',
      steps: ['Read the two values with Get-DkimSigningConfig in Exchange Online PowerShell.', 'Publish them as CNAME records.', 'Turn on DKIM for the domain in the Defender portal.'],
      impact: 'None for the people who send mail.', effort: 'low',
    },
    references: [guide('DKIM', 'dkim')], frameworks,
    evaluate({ data }) {
      const own = data.mailDomains.filter((d) => usesMicrosoft(d) && !isParked(d)), hits = own.filter((d) => dkimState(d) === 'Missing');
      const evidence = [{ dataset: 'mailDomains' as const, label: 'Domains with mail in Microsoft 365', value: own.length }, { dataset: 'mailDomains' as const, label: 'Without a DKIM key', value: hits.length }];
      if (!own.length) return outcome('NOT_APPLICABLE', 'No domain uses Microsoft 365 for mail.', evidence);
      if (!hits.length) return outcome('PASS', 'Every domain with mail in Microsoft 365 has a DKIM key.', evidence);
      return outcome('FAIL', `${n(hits.length, 'domain has', 'domains have')} no DKIM key.`, evidence, hits.map((d) => ref(d, 'No key for selector1 or selector2')));
    },
  }),
  define({
    id: 'EM-003', title: 'DMARC stops fake mail from your domains', category: 'email', severity: 'high',
    description: 'Checks that every domain tells receivers to stop mail that only pretends to come from it.',
    rationale: 'Fake invoices and messages from the boss work best when the address is your real one.',
    datasets: ['mailDomains'],
    remediation: {
      summary: 'Publish DMARC, watch the reports, and then tighten it.',
      steps: ['Set up SPF and DKIM first.', 'Publish a DMARC record with p=none and an address for reports.', 'Fix the senders that fail.', 'Change to p=quarantine, and then to p=reject.', 'For a domain without mail, publish p=reject at once.'],
      impact: 'Real mail from a sender that is not set up can be stopped when you tighten it.', effort: 'medium',
    },
    references: [guide('DMARC', 'dmarc')], frameworks,
    evaluate({ data }) {
      const all = data.mailDomains, hits = all.map((d) => ({ d, s: dmarcState(d) })).filter((h) => h.s !== 'Stops fakes'), missing = hits.filter((h) => h.s === 'Missing').length;
      const evidence = [{ dataset: 'mailDomains' as const, label: 'Domains', value: all.length }, { dataset: 'mailDomains' as const, label: 'Without DMARC', value: missing }, { dataset: 'mailDomains' as const, label: 'With DMARC that does not stop everything', value: hits.length - missing }];
      if (!all.length) return outcome('NOT_APPLICABLE', 'The tenant has no domains of its own.', evidence);
      if (!hits.length) return outcome('PASS', 'Every domain tells receivers to stop fake mail.', evidence);
      const words = { Missing: 'No DMARC policy', 'Only watches': 'p=none, so fake mail is still delivered', Partly: 'Applies to only a part of the mail' };
      return outcome(missing ? 'FAIL' : 'WARNING', missing ? `Anyone can send mail that looks like it comes from ${n(missing, 'of your domains', 'of your domains')}.` : `${n(hits.length, 'domain has', 'domains have')} DMARC that does not stop all fake mail.`, evidence, hits.map(({ d, s }) => ref(d, words[s as keyof typeof words])));
    },
  }),
];
