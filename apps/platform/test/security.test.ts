import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRiskGraph, buildReport, CONTROLS, DEFAULT_SETTINGS, REPORT_KINDS, type ReportKind, runAssessment } from '@lantern/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Connection } from '@/db/client';
import type { Role, WorkStatus } from '@/db/schema';
import { answer, buildRequest } from '@/server/ai';
import { parseConfig } from '@/server/config';
import { checkSignIn, checkTenantAdmin, consumeState, createState } from '@/server/entra';
import { renderPdf } from '@/server/pdf';
import { allow } from '@/server/rate-limit';
import { atLeast, checkTransition, ROLES, TRANSITIONS } from '@/server/roles';
import { data, NOW, open } from './helpers';

describe('remediation workflow', () => {
  const base = { userId: 'u1', requestedBy: 'u2', reason: 'Good reason', until: '2027-06-01', today: '2027-01-15' }, all = Object.keys(TRANSITIONS) as WorkStatus[];
  it('checks every status, target and role against the table', () => {
    for (const from of all) for (const to of all) for (const role of ROLES) { const t = TRANSITIONS[from].find((x) => x.to === to); expect(checkTransition({ ...base, from, to, role }).ok, `${from} ${to} ${role}`).toBe(!!t && atLeast(role, t.min)); }
  });
  it('nobody can set resolved by hand', () => { for (const from of all) expect(checkTransition({ ...base, from, to: 'resolved', role: 'owner' }).ok).toBe(false); });
  it('viewers can change nothing', () => { for (const from of all) for (const to of all) expect(checkTransition({ ...base, from, to, role: 'viewer' as Role }).ok).toBe(false); });
  it('the requester cannot approve, a reason is needed, and an acceptance needs a future date', () => {
    expect(checkTransition({ ...base, from: 'awaiting_approval', to: 'approved', role: 'owner', requestedBy: 'u1' }).ok).toBe(false);
    expect(checkTransition({ ...base, from: 'open', to: 'false_positive', role: 'admin', reason: '  ' }).ok).toBe(false);
    for (const until of [undefined, '2027-01-15', '2020-01-01']) expect(checkTransition({ ...base, from: 'open', to: 'risk_accepted', role: 'admin', until }).ok).toBe(false);
  });
});
describe('sign-in state', () => {
  let c: Connection; beforeAll(async () => { c = await open(); }); afterAll(() => c.close());
  it('works once', async () => { const s = await createState(c.db, { a: '1' }, 'browser', NOW); expect(await consumeState(c.db, s, 'browser', NOW)).toEqual({ a: '1' }); expect(await consumeState(c.db, s, 'browser', NOW)).toBeNull(); });
  it('is tied to the browser and expires', async () => {
    const s = await createState(c.db, {}, 'browser', NOW); expect(await consumeState(c.db, s, 'other', NOW)).toBeNull(); expect(await consumeState(c.db, s, undefined, NOW)).toBeNull();
    expect(await consumeState(c.db, s, 'browser', new Date(NOW.getTime() + 11 * 60_000))).toBeNull(); expect(await consumeState(c.db, null, 'browser')).toBeNull();
  });
});
describe('claims', () => {
  const o = { nonce: 'n', homeTenantId: 'AAAA' }, ok = { nonce: 'n', tid: 'aaaa', oid: 'o', roles: ['Lantern.Analyst'] };
  it('accepts the home tenant with an app role and picks the highest role', () => { expect(checkSignIn(ok, o)).toMatchObject({ ok: true, value: { role: 'analyst' } }); expect(checkSignIn({ ...ok, roles: ['Lantern.Viewer', 'Lantern.Admin'] }, o)).toMatchObject({ value: { role: 'admin' } }); });
  it.each([['nonce', { nonce: 'x' }], ['nonce', { nonce: undefined }], ['tenant', { tid: 'bbbb' }], ['tenant', { oid: undefined }], ['role', { roles: [] }], ['role', { roles: ['Owner'] }]])('refuses: %s %o', (error, change) => expect(checkSignIn({ ...ok, ...change }, o)).toEqual({ ok: false, error }));
  it('only an administrator who can consent may connect a tenant', () => {
    const admin = { nonce: 'n', tid: 'T', wids: ['62e90394-69f5-4237-9190-012177145e10'], preferred_username: 'a@contoso.example' };
    expect(checkTenantAdmin(admin, 'n')).toEqual({ ok: true, value: { tid: 't', domain: 'contoso.example' } });
    expect(checkTenantAdmin({ ...admin, wids: ['b79fbf4d-3ef9-4689-8143-76b194e85509'] }, 'n').ok).toBe(false); expect(checkTenantAdmin(admin, 'other').ok).toBe(false);
  });
});
describe('configuration', () => {
  const live = { LANTERN_MODE: 'live', DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x'.repeat(32), LANTERN_BASE_URL: 'https://lantern.example', ENTRA_SIGNIN_CLIENT_ID: 'a', ENTRA_SIGNIN_CLIENT_SECRET: 'b', ENTRA_HOME_TENANT_ID: 'c', ENTRA_COLLECTOR_CLIENT_ID: 'd', ENTRA_COLLECTOR_CERT_PATH: 'e', ENTRA_COLLECTOR_CERT_THUMBPRINT: 'f' };
  it('defaults to a local demo without AI', () => expect(parseConfig({})).toMatchObject({ LANTERN_MODE: 'demo', AI_PROVIDER: 'none' }));
  it('live mode needs every setting, a long secret and https', () => {
    expect(() => parseConfig(live)).not.toThrow();
    for (const k of Object.keys(live).filter((x) => x !== 'LANTERN_MODE' && x !== 'LANTERN_BASE_URL')) expect(() => parseConfig({ ...live, [k]: '' }), k).toThrow(k);
    expect(() => parseConfig({ ...live, SESSION_SECRET: 'short' })).toThrow(/32/); expect(() => parseConfig({ ...live, LANTERN_BASE_URL: 'http://lantern.example' })).toThrow(/https/);
  });
  it('an AI provider needs its settings', () => expect(() => parseConfig({ AI_PROVIDER: 'azure-openai' })).toThrow(/AI_ENDPOINT/));
});
const sets = data(), results = runAssessment(sets, NOW, DEFAULT_SETTINGS), chains = buildRiskGraph(sets, NOW, DEFAULT_SETTINGS).chains, ctx = { results, chains, assessedAt: NOW.toISOString() };
describe('AI adapter', () => {
  const cfg = parseConfig({ AI_PROVIDER: 'openai-compatible', AI_ENDPOINT: 'https://ai.example/v1/', AI_API_KEY: 'KEY-123', AI_MODEL: 'm' }), reply = (content: string) => vi.fn(async () => Response.json({ choices: [{ message: { content } }] })) as unknown as typeof fetch;
  it('sends no names, accounts or IDs, and keeps the key out of the body', () => {
    const { url, init } = buildRequest(cfg, 'What about dana@contoso.com?', ctx), body = String(init.body);
    expect(url).toBe('https://ai.example/v1/chat/completions'); expect(body).not.toContain('KEY-123'); expect(body).not.toContain('dana@contoso.com');
    for (const u of sets.users.data!.slice(0, 40)) { expect(body).not.toContain(u.userPrincipalName); expect(body).not.toContain(u.id); expect(body).not.toContain(u.displayName); }
    for (const g of sets.groups.data!) expect(body).not.toContain(g.id);
    expect(JSON.parse(body)).not.toHaveProperty('tools');
  });
  it('keeps an answer that cites real controls', async () => expect(await answer('x', ctx, cfg, reply('Start with [PA-002].'))).toMatchObject({ engine: 'provider', citations: ['PA-002'] }));
  it('discards an answer that cites an invented control', async () => { const a = await answer('What first?', ctx, cfg, reply('Fix [XX-999].')); expect(a.engine).toBe('local'); expect(a.notice).toMatch(/discarded/); });
  it('falls back openly when the provider fails', async () => expect(await answer('x', ctx, cfg, (async () => new Response('', { status: 500 })) as typeof fetch)).toMatchObject({ engine: 'local', notice: expect.stringMatching(/did not answer/) }));
  it('makes no request without a provider', async () => { const f = reply('no'); expect((await answer('What first?', ctx, parseConfig({}), f)).engine).toBe('local'); expect(f).not.toHaveBeenCalled(); });
});
describe('reports', () => {
  it.each(Object.keys(REPORT_KINDS) as ReportKind[])('renders the %s report as a PDF', async (kind) => {
    const pdf = await renderPdf(buildReport(kind, { tenant: 'Åkermark & Søn', demo: true, assessedAt: NOW.toISOString(), generatedAt: NOW.toISOString(), currency: 'USD', results, chains, datasetStatus: {}, licences: null, remediation: [], history: [{ date: '2026-11-01T00:00:00.000Z', security: 20, copilot: null, coverage: 90 }, { date: '2026-12-01T00:00:00.000Z', security: 30, copilot: 25, coverage: 100 }] }));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(pdf.length).toBeGreaterThan(3000);
  });
});
describe('source rules', () => {
  const src = join(import.meta.dirname, '../src'), files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f, text: readFileSync(join(src, f), 'utf8') }));
  it('only reviewed files open the database without a tenant', () => {
    expect(files.filter((x) => /\bgetDb\(\)/.test(x.text)).map((x) => x.f).sort()).toEqual(['app/(workspace)/settings/page.tsx', 'app/(workspace)/tenants/page.tsx', 'app/api/auth/callback/route.ts', 'app/api/auth/signin/route.ts', 'app/api/auth/signout/route.ts', 'app/api/connect/callback/route.ts', 'app/api/connect/start/route.ts', 'app/api/health/route.ts', 'server/actions.ts', 'server/db.ts', 'server/jobs.ts', 'server/session.ts']);
  });
  it('demo data is only imported by the demo module', () => expect(files.filter((x) => x.text.includes('@lantern/demo')).map((x) => x.f)).toEqual(['server/demo.ts']));
  it('the demo module is only loaded on demand', () => expect(files.filter((x) => /from ['"](\.|@\/server)\/demo['"]/.test(x.text)).map((x) => x.f)).toEqual([]));
  it('nothing is kept in browser storage', () => expect(files.filter((x) => /localStorage|sessionStorage|indexedDB/.test(x.text)).map((x) => x.f)).toEqual([]));
  it('every tenant page and route checks access', () => { for (const x of files.filter((x) => /^app\/(api\/)?t\/\[tenantId\].*(page|route|layout)\.tsx?$/.test(x.f))) expect(/requireTenant\(|loadTenant\(/.test(x.text), x.f).toBe(true); });
  it('has unique control IDs', () => expect(new Set(CONTROLS.map((x) => x.id)).size).toBe(CONTROLS.length));
});
it('the rate limit counts per key and resets', () => { expect([1, 2, 3].map(() => allow('k', 2, 1000, 0))).toEqual([true, true, false]); expect(allow('other', 2, 1000, 0)).toBe(true); expect(allow('k', 2, 1000, 1001)).toBe(true); });

describe('log messages', () => {
  it('leaves out the values of a failed query', async () => {
    const { reason } = await import('@/server/log');
    expect(reason(new Error('Failed query: insert into users\nparams: Anna Test', { cause: new Error('duplicate key') }))).toBe('Database: duplicate key');
    expect(reason(new TypeError('x'))).toBe('TypeError: x'); expect(reason('x')).toBe('Unknown error');
  });
});

describe('collector token', () => {
  const token = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
  it('asks for a new token before every assessment', async () => {
    const { prepareCollector } = await import('@/server/entra'), issue = vi.fn(async () => token({ roles: ['User.Read.All'] }));
    await prepareCollector('t', issue); expect(issue).toHaveBeenCalledWith('t', true);
  });
  it.each([{}, { roles: [] }])('stops when consent has not taken effect: %o', async (claims) => {
    const { prepareCollector } = await import('@/server/entra');
    await expect(prepareCollector('t', async () => token(claims))).rejects.toThrow('not activated');
  });
  it('lets Graph decide when the token cannot be read, and passes on a refused token', async () => {
    const { prepareCollector } = await import('@/server/entra');
    await expect(prepareCollector('t', async () => 'opaque')).resolves.toBeUndefined();
    await expect(prepareCollector('t', async () => { throw new Error('AADSTS'); })).rejects.toThrow('AADSTS');
  });
});

describe('long PDF reports', () => {
  it('handles thousands of rows', async () => {
    const { renderPdf } = await import('@/server/pdf');
    const rows = Array.from({ length: 3000 }, (_, i) => ['ID-001', 'user', `Person ${i}`, `person${i}@test.example`]);
    const pdf = await renderPdf({ kind: 'technical', title: 'Long', tenant: 'T', demo: true, assessedAt: NOW.toISOString(), generatedAt: NOW.toISOString(), headline: { label: 'Security score', value: null }, summary: [], blocks: [{ type: 'table', columns: ['Control', 'Type', 'Name', 'Detail'], rows }], methodology: [], limitations: [] });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(Number(/\/Count (\d+)/.exec(pdf.toString('latin1'))![1])).toBeGreaterThan(60);
  }, 180_000);
  it('splits long tables without losing or repeating a row', async () => {
    const { sections } = await import('@/server/pdf');
    const table = (n: number) => ({ type: 'table' as const, columns: ['Name'], rows: Array.from({ length: n }, (_, i) => [`${n}-${i}`]) });
    for (const sizes of [[0], [300], [320], [321], [3000], [290, 25, 700]]) {
      const parts = sections(sizes.map(table)), rows = parts.flat().flatMap((b) => (b.type === 'table' ? b.rows : []));
      expect(rows).toEqual(sizes.flatMap((n) => table(n).rows));
      expect(Math.max(...parts.map((p) => p.reduce((n, b) => n + (b.type === 'table' ? b.rows.length : 0), 0)))).toBeLessThanOrEqual(340);
    }
    expect(sections([table(100), table(150)])).toHaveLength(1);
  });
});
