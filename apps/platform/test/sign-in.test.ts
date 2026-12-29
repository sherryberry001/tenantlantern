import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({ cookies: async () => ({
  get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
  set: (a: string | { name: string; value: string; maxAge?: number }, v?: string, o?: { maxAge?: number }) => { const [n, value, age] = typeof a === 'string' ? [a, v!, o?.maxAge] : [a.name, a.value, a.maxAge]; if (age === 0) jar.delete(n); else jar.set(n, value); },
}) }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); }, notFound: () => { throw new Error('not found'); } }));

/** The real Microsoft library against a fake token endpoint, so its own checks run too. */
const HOME = '11111111-1111-4111-8111-111111111111', CLIENT = '22222222-2222-4222-8222-222222222222';
const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
let bodies: string[] = [], wids: string[] = [];
const tokenEndpoint = (nonce: string | undefined) => vi.stubGlobal('fetch', vi.fn(async (url: unknown, init: RequestInit = {}) => {
  if (!String(url).includes('/oauth2/v2.0/token')) return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
  bodies.push(String(init.body));
  const now = Math.floor(Date.now() / 1000), claims = { aud: CLIENT, iss: `https://login.microsoftonline.com/${HOME}/v2.0`, tid: HOME, oid: CLIENT, sub: 's', iat: now, nbf: now, exp: now + 3600, nonce, roles: ['Lantern.Owner'], wids, name: 'Test Person', preferred_username: 'person@home.example', ver: '2.0' };
  return new Response(JSON.stringify({ token_type: 'Bearer', scope: 'openid profile', expires_in: 3600, access_token: 'a', id_token: `${part({ alg: 'RS256', typ: 'JWT' })}.${part(claims)}.x`, client_info: part({ uid: 'o', utid: HOME }) }), { headers: { 'content-type': 'application/json' } });
}));

describe('code exchange with the Microsoft library', () => {
  beforeEach(() => {
    bodies = []; vi.resetModules();
    for (const [k, v] of Object.entries({ LANTERN_BASE_URL: 'http://localhost:3200', ENTRA_HOME_TENANT_ID: HOME, ENTRA_SIGNIN_CLIENT_ID: CLIENT, ENTRA_SIGNIN_CLIENT_SECRET: 'not-a-real-secret' })) vi.stubEnv(k, v);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it.each(['auth', 'connect'] as const)('accepts the nonce we sent: %s', async (kind) => {
    tokenEndpoint('expected'); const { redeem } = await import('@/server/entra');
    expect(await redeem(kind, 'code', 'verifier', 'expected')).toMatchObject({ tid: HOME, nonce: 'expected', roles: ['Lantern.Owner'] });
    expect(bodies[0]).toContain('code_verifier=verifier');
  });
  it.each(['other', undefined])('refuses a token with nonce %s', async (nonce) => {
    tokenEndpoint(nonce); const { redeem } = await import('@/server/entra');
    await expect(redeem('auth', 'code', 'verifier', 'expected')).rejects.toMatchObject({ errorCode: 'nonce_mismatch' });
  });
});

describe('from sign-in to a connected tenant', () => {
  const g = globalThis as { __lanternDb?: Promise<{ close: () => Promise<void> }> };
  const ADMIN = '62e90394-69f5-4237-9190-012177145e10', base = 'http://localhost:3200';
  beforeEach(async () => {
    jar.clear(); bodies = []; wids = [ADMIN]; vi.resetModules(); await (await g.__lanternDb)?.close(); g.__lanternDb = undefined;
    const { open } = await import('./helpers'); vi.stubEnv('TEST_DATABASE_URL', ''); g.__lanternDb = open();
    for (const [k, v] of Object.entries({ LANTERN_MODE: 'live', DATABASE_URL: 'postgres://unused', SESSION_SECRET: 'x'.repeat(40), LANTERN_BASE_URL: base, ENTRA_HOME_TENANT_ID: HOME, ENTRA_SIGNIN_CLIENT_ID: CLIENT, ENTRA_SIGNIN_CLIENT_SECRET: 'not-a-real-secret', ENTRA_COLLECTOR_CLIENT_ID: '33333333-3333-4333-8333-333333333333', ENTRA_COLLECTOR_CERT_PATH: '/none', ENTRA_COLLECTOR_CERT_THUMBPRINT: 'AA' })) vi.stubEnv(k, v);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  afterAll(async () => { await (await g.__lanternDb)?.close(); g.__lanternDb = undefined; });
  const at = (r: Response) => new URL(r.headers.get('location')!);
  /** What Microsoft does: comes back with a code, and a token with the nonce from the request. */
  const signIn = async () => {
    const start = at(await (await import('@/app/api/auth/signin/route')).GET(new Request(`${base}/api/auth/signin`))); tokenEndpoint(start.searchParams.get('nonce')!);
    return at(await (await import('@/app/api/auth/callback/route')).GET(new Request(`${base}/api/auth/callback?code=c&state=${start.searchParams.get('state')}`)));
  };
  const connect = async () => {
    const r = await (await import('@/app/api/connect/start/route')).POST(new Request(`${base}/api/connect/start`, { method: 'POST', headers: { origin: base } }));
    const start = at(r); tokenEndpoint(start.searchParams.get('nonce')!);
    return at(await (await import('@/app/api/connect/callback/route')).GET(new Request(`${base}/api/connect/callback?code=c&state=${start.searchParams.get('state')}`)));
  };
  it('lets the person choose another account after a refusal', async () => {
    const { GET } = await import('@/app/api/auth/signin/route');
    expect(at(await GET(new Request(`${base}/api/auth/signin`))).searchParams.get('prompt')).toBeNull();
    expect(at(await GET(new Request(`${base}/api/auth/signin?switch=1`))).searchParams.get('prompt')).toBe('select_account');
  });
  const viewer = async () => (await import('@/server/session')).getViewer();

  it('signs in, also on top of an earlier session', async () => {
    expect((await signIn()).pathname).toBe('/'); expect(await viewer()).toMatchObject({ name: 'Test Person', role: 'owner', tenants: [] });
    const first = jar.get('lantern'); expect((await signIn()).pathname).toBe('/'); expect(jar.get('lantern')).not.toBe(first);
  });
  it('signs out', async () => {
    await signIn(); await (await import('@/app/api/auth/signout/route')).POST(new Request(`${base}/api/auth/signout`, { method: 'POST', headers: { origin: base } }));
    expect(await viewer()).toBeNull();
  });
  it('connects a tenant after consent, once', async () => {
    await signIn();
    for (let i = 0; i < 2; i++) {
      const consent = await connect(); expect(consent.pathname).toBe(`/${HOME}/v2.0/adminconsent`);
      const url = `${base}/api/connect/callback?admin_consent=True&tenant=${HOME}&state=${consent.searchParams.get('state')}`, { GET } = await import('@/app/api/connect/callback/route');
      const done = at(await GET(new Request(url))), v = await viewer();
      expect(v!.tenants).toHaveLength(1); expect(v!.tenants[0]).toMatchObject({ entraTenantId: HOME, mode: 'live', domain: 'home.example' }); expect(done.pathname).toBe(`/t/${v!.tenants[0]!.id}`);
      expect(at(await GET(new Request(url))).search).toBe('?error=state');
    }
  });
  it('refuses to connect without an administrator role, and consent for another tenant', async () => {
    await signIn(); wids = []; expect((await connect()).search).toBe('?error=not_admin'); wids = [ADMIN];
    const consent = await connect();
    expect(at(await (await import('@/app/api/connect/callback/route')).GET(new Request(`${base}/api/connect/callback?admin_consent=True&tenant=${CLIENT}&state=${consent.searchParams.get('state')}`))).search).toBe('?error=consent');
  });
});
