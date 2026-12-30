import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessChanges, type MailDomain } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), MX = 'x-example.mail.protection.outlook.com', SPF = 'v=spf1 include:spf.protection.outlook.com -all';
const domain = (x: Partial<MailDomain> = {}): MailDomain => ({ domain: 'x.example', mx: [MX], spf: [SPF], spfLookups: 2, dmarc: { record: 'v=DMARC1; p=reject; rua=mailto:a@x.example', on: 'x.example' }, dkim: ['selector1'], ...x });
function run(b: MailDomain[] | null, a: MailDomain[], sb = 'ok', sa = 'ok') {
  const d = generateDatasets(PROFILES[0]!, now), put = (data: MailDomain[] | null, status: string) => ({ ...d, mailDomains: { ...d.mailDomains, status, data } }) as typeof d;
  return accessChanges(put(b, b ? sb : 'error'), put(a, sa));
}
const said = (o: Partial<MailDomain>, n: Partial<MailDomain>) => run([domain(o)], [domain(n)]).changes.map((c) => [c.priority, c.what]);
const dmarc = (record: string, on = 'x.example') => ({ dmarc: { record, on } });

describe('changes in email domains', () => {
  it('ignores what means the same', () => {
    expect(said({ mx: ['a.example', 'b.example'], spf: ['v=spf1 include:A.example ip4:192.0.2.1 -all'], ...dmarc('v=DMARC1; p=reject; rua=mailto:a@x.example,mailto:b@x.example') }, { mx: ['b.example', 'a.example'], spf: ['v=spf1 ip4:192.0.2.1  +include:a.example -all'], ...dmarc('v=DMARC1;p=reject;rua=mailto:b@x.example, mailto:a@x.example;'), dkim: ['selector2'] })).toEqual([]);
    expect(said({}, {})).toEqual([]); expect(said({}, { dkim: ['selector2'] })).toEqual([]);
    expect(said(dmarc('v=DMARC1; p=reject'), dmarc('v=DMARC1;  P=reject;'))).toEqual([]);
  });
  it('notices where mail goes', () => {
    expect(said({}, { mx: ['mx.other.example'] })).toEqual([['high', 'Mail goes somewhere else']]); expect(said({}, { mx: [MX, 'mx.other.example'] })).toEqual([['high', 'New mail server']]);
    expect(said({ mx: [MX, 'old.example'] }, {})).toEqual([['low', 'Mail server removed']]); expect(said({}, { mx: [] })).toEqual([['high', 'No longer receives mail']]); expect(said({ mx: [] }, {})).toEqual([['medium', 'Starts to receive mail']]);
  });
  it('tells a weaker DMARC from a better one', () => {
    expect(said({}, dmarc('v=DMARC1; p=none; rua=mailto:a@x.example'))).toEqual([['high', 'Weaker against fake mail']]); expect(said({}, { dmarc: null })).toEqual([['high', 'Weaker against fake mail']]);
    expect(said(dmarc('v=DMARC1; p=none'), dmarc('v=DMARC1; p=quarantine'))).toEqual([['low', 'Better against fake mail']]); expect(said(dmarc('v=DMARC1; p=reject'), dmarc('v=DMARC1; p=quarantine'))).toEqual([['low', 'DMARC record changed']]);
    const r = run([domain()], [domain(dmarc('v=DMARC1; p=reject; rua=mailto:z@evil.example'))]).changes[0]!; expect(r).toMatchObject({ priority: 'medium', what: 'DMARC reports changed address', detail: 'From a@x.example to z@evil.example', page: 'email', start: null });
  });
  it('says a shared DMARC record once', () => {
    const sub = (r: string) => domain({ domain: 'mail.x.example', ...dmarc(r) }), weak = 'v=DMARC1; p=none; rua=mailto:a@x.example', strong = 'v=DMARC1; p=reject; rua=mailto:a@x.example';
    expect(run([domain(), sub(strong)], [domain(dmarc(weak)), sub(weak)]).changes.map((c) => c.who)).toEqual(['x.example']); expect(run([sub(strong)], [sub(weak)]).changes).toHaveLength(1);
  });
  it('names who may send, and when SPF breaks', () => {
    const r = run([domain()], [domain({ spf: ['v=spf1 include:spf.protection.outlook.com include:mailer.example -all'] })]).changes; expect(r).toMatchObject([{ priority: 'medium', what: 'New sender allowed', detail: 'Can send mail as this domain: include:mailer.example' }]);
    expect(said({ spf: ['v=spf1 include:spf.protection.outlook.com ip4:192.0.2.1 -all'] }, {})).toEqual([['low', 'Sender no longer allowed']]);
    for (const [x, why] of [[{ spf: [] }, 'gone'], [{ spf: [SPF, SPF] }, '2 records'], [{ spfLookups: 12 }, '12 DNS lookups'], [{ spf: [SPF.replace('-all', '?all')] }, 'no longer says no']] as const) { const c = run([domain()], [domain(x as Partial<MailDomain>)]).changes; expect(c).toHaveLength(1); expect(c[0]).toMatchObject({ priority: 'high', what: 'SPF stopped working' }); expect(c[0]!.detail).toContain(why); }
    expect(said({ spf: [] }, {})).toEqual([['low', 'SPF works now']]);
  });
  it('follows DKIM keys and domains, and never guesses from an incomplete list', () => {
    expect(said({}, { dkim: [] })).toEqual([['medium', 'DKIM key is gone']]); expect(said({ dkim: [] }, {})).toEqual([['low', 'DKIM key published']]);
    const two = [domain(), domain({ domain: 'y.example', ...dmarc('v=DMARC1; p=reject', 'y.example') })];
    expect(run([domain()], two).changes.map((c) => [c.what, c.detail])).toEqual([['New domain', 'Fake mail is stopped']]); expect(run(two, [domain()]).changes.map((c) => c.what)).toEqual(['Domain removed']);
    const p = run([domain()], two, 'partial'); expect(p.changes).toEqual([]); expect(p.gaps.join()).toContain('Email domains were only partly read'); expect(run(two, [domain()], 'ok', 'partial').changes).toEqual([]);
    const none = run(null, two); expect(none.changes).toEqual([]); expect(none.gaps.join()).toContain('Email domains could not be compared');
  });
});
