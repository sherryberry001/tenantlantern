import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { collectLive, CONTROL_BY_ID, type Datasets, dkimState, dmarcState, dnsText, evaluateControl, GraphClient, type MailDomain, mailReview, runAssessment, spfState } from '../src/index';
import { type DnsLookup, readMailDomains } from '../src/graph/mail-dns';

const now = new Date('2026-12-30T09:00:00Z'), MX = 'x.mail.protection.outlook.com', SPF = 'v=spf1 include:spf.protection.outlook.com -all';
const dom = (x: Partial<MailDomain> = {}): MailDomain => ({ domain: 'a.example', mx: [MX], spf: [SPF], spfLookups: 1, dmarc: { record: 'v=DMARC1; p=reject', on: 'a.example' }, dkim: ['selector1'], ...x });
const make = (...data: MailDomain[]): Datasets => { const d = structuredClone(generateDatasets(PROFILES[0]!, now)); d.mailDomains = { ...d.mailDomains, status: 'ok', data }; return d; };
const dns = (txt: Record<string, string[] | 'fail'>, mx: Record<string, string[]> = {}): DnsLookup => ({ txt: async (n) => { const x = txt[n] ?? []; if (x === 'fail') throw new Error('timeout'); return x; }, mx: async (n) => mx[n] ?? [] });
const read = async (names: string[], d: DnsLookup) => (await readMailDomains(names, d)).data;

describe('reading DNS', () => {
  it('reads the records, and leaves the Microsoft address out', async () => {
    const data = await read(['a.example', 'x.onmicrosoft.com', 'x.mail.onmicrosoft.com'], dns({ 'a.example': ['google-site=1', SPF], '_dmarc.a.example': ['v=DMARC1; p=none'], 'selector1._domainkey.a.example': ['v=DKIM1; k=rsa; p=ABC'], 'selector2._domainkey.a.example': ['v=DKIM1; p='] }, { 'a.example': [`${MX}.`] }));
    expect(data).toEqual([{ domain: 'a.example', mx: [MX], spf: [SPF], spfLookups: 1, dmarc: { record: 'v=DMARC1; p=none', on: 'a.example' }, dkim: ['selector1'] }]);
  });
  it('counts lookups through includes, and survives a loop', async () => {
    const t = { 'a.example': ['v=spf1 mx a:b.example ip4:1.2.3.4 include:one.example ~all'], 'one.example': ['v=spf1 include:two.example exists:%{i}.x -all'], 'two.example': ['v=spf1 ip6:::1 -all'], 'loop.example': ['v=spf1 include:loop.example -all'] }, data = await read(['a.example', 'loop.example'], dns(t));
    expect(data.map((d) => d.spfLookups)).toEqual([5, 25]); expect(spfState(data[1]!)).toBe('Broken');
  });
  it('finds DMARC on the domain above, and ignores two records', async () => {
    const data = await read(['m.a.example', 'b.example'], dns({ '_dmarc.a.example': ['v=DMARC1; p=reject; sp=none'], '_dmarc.b.example': ['v=DMARC1; p=none', 'v=DMARC1; p=reject'] }));
    expect(data.map((d) => d.dmarc?.on ?? null)).toEqual(['a.example', null]); expect(data.map(dmarcState)).toEqual(['Only watches', 'Missing']);
  });
  it('does not take a timeout for a missing record', async () => {
    const r = await readMailDomains(['a.example', 'b.example'], dns({ '_dmarc.a.example': 'fail' })); expect(r.data.map((d) => d.domain)).toEqual(['b.example']); expect(r.partial).toContain('1 domain');
    await expect(readMailDomains(['a.example'], dns({ 'a.example': 'fail' }))).rejects.toThrow(); expect(await readMailDomains([], dns({}))).toMatchObject({ data: [] });
    expect((await read(['a.example'], dns({ 'a.example': ['v=spf1 include:slow.example -all'], 'slow.example': 'fail' })))[0]!.spfLookups).toBeNull();
  });
  it('is collected with DNS, and an error without', async () => {
    const f = async (u: unknown) => new Response(JSON.stringify({ value: String(u).includes('/organization') ? [{ id: 'o', displayName: 'O', verifiedDomains: [{ name: 'A.example' }] }] : [] })), g = () => new GraphClient({ getToken: async () => 't', fetch: f as unknown as typeof fetch, sleep: async () => {} });
    expect((await collectLive(g(), ['core'], undefined, dns({ 'a.example': [SPF] }))).mailDomains).toMatchObject({ status: 'ok', data: [{ domain: 'a.example', spf: [SPF] }] }); expect((await collectLive(g(), ['core'])).mailDomains).toMatchObject({ status: 'error', data: null });
  });
});

describe('judging the records', () => {
  it.each([[SPF, 'OK'], ['v=spf1 mx ~all', 'OK'], ['v=spf1 redirect=x.example', 'OK'], ['v=spf1 mx ?all', 'Open'], ['v=spf1 +all', 'Open'], ['v=spf1 all', 'Open'], ['v=spf1 include:all.example', 'Open']])('SPF "%s" is %s', (s, want) => expect(spfState(dom({ spf: [s] }))).toBe(want));
  it('knows broken, missing and parked', () => {
    expect(spfState(dom({ spf: [SPF, SPF] }))).toBe('Broken'); expect(spfState(dom({ spfLookups: 11 }))).toBe('Broken'); expect(spfState(dom({ spfLookups: null }))).toBe('OK'); expect(spfState(dom({ spf: [] }))).toBe('Missing');
    expect(spfState(dom({ mx: [], spf: [] }))).toBe('Not needed'); expect(spfState(dom({ mx: [], spf: [], dmarc: null }))).toBe('Missing'); expect(dkimState(dom({ mx: [], spf: [], dkim: [] }))).toBe('Not needed');
    expect(dkimState(dom({ dkim: [] }))).toBe('Missing'); expect(dkimState(dom({ mx: ['mx.other.example'], spf: ['v=spf1 mx -all'], dkim: [] }))).toBe('Not Microsoft');
  });
  it.each([['v=DMARC1;p=reject', 'Stops fakes'], ['v=DMARC1; p=quarantine; pct=50', 'Partly'], ['v=DMARC1; p=reject; t=y', 'Partly'], ['v=DMARC1; p=none', 'Only watches'], ['v=DMARC1; rua=mailto:x@y', 'Missing'], ['v=DMARC1; p=REJECT; sp=none', 'Stops fakes']])('DMARC "%s" is %s', (record, want) => expect(dmarcState(dom({ dmarc: { record, on: 'a.example' } }))).toBe(want));
  it('suggests records that keep what is already there', () => {
    const steps = (x: Partial<MailDomain>) => mailReview(make(dom(x)))!.steps.map((s) => [s.what, s.value]);
    expect(steps({})).toEqual([]); expect(steps({ dmarc: { record: 'v=DMARC1; p=none; rua=mailto:r@a.example', on: 'a.example' } })).toEqual([['Change', 'v=DMARC1; p=quarantine; rua=mailto:r@a.example']]);
    expect(steps({ dmarc: { record: 'v=DMARC1; p=reject; pct=20; rua=mailto:r@x', on: 'a.example' } })).toEqual([['Change', 'v=DMARC1; p=reject; rua=mailto:r@x']]); expect(steps({ spf: ['v=spf1 mx ?all'] })).toEqual([['Change', 'v=spf1 mx -all']]); expect(steps({ spf: ['v=spf1 mx'] })).toEqual([['Change', 'v=spf1 mx -all']]);
    expect(steps({ mx: [], spf: [], dkim: [], dmarc: null })).toEqual([['Add', 'v=spf1 -all'], ['Add', 'v=DMARC1; p=reject']]); expect(steps({ dkim: [] })).toHaveLength(2);
    const r = mailReview(make(dom(), dom({ domain: 'b.example', dmarc: null })))!; expect(r).toMatchObject({ open: 1, rows: [{ domain: 'b.example' }, { domain: 'a.example' }] }); expect(dnsText(r.steps)).toContain('Add: TXT _dmarc.b.example');
  });
  it('gives the controls the same answer', () => {
    const says = (id: string, ...x: MailDomain[]) => evaluateControl(CONTROL_BY_ID.get(id)!, make(...x), now).status, parked = dom({ mx: [], spf: [], dkim: [], dmarc: null });
    expect([says('EM-001', dom(), parked), says('EM-001', dom({ spf: [] })), says('EM-002', parked), says('EM-003', dom({ dmarc: { record: 'v=DMARC1; p=none', on: 'a.example' } })), says('EM-003', parked), says('EM-003')]).toEqual(['WARNING', 'FAIL', 'NOT_APPLICABLE', 'WARNING', 'FAIL', 'NOT_APPLICABLE']);
  });
  it('says not collected for an assessment that is older than the data', () => {
    const d = make(dom()); delete (d as Partial<Datasets>).mailDomains; expect(mailReview(d)).toBeNull(); expect(runAssessment(d, now).find((r) => r.controlId === 'EM-003')).toMatchObject({ status: 'UNKNOWN' });
  });
});
