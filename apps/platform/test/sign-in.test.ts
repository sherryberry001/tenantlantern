import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The real Microsoft library against a fake token endpoint, so its own checks run too. */
const HOME = '11111111-1111-4111-8111-111111111111', CLIENT = '22222222-2222-4222-8222-222222222222';
const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
let bodies: string[] = [];
const tokenEndpoint = (nonce: string | undefined) => vi.stubGlobal('fetch', vi.fn(async (url: unknown, init: RequestInit = {}) => {
  if (!String(url).includes('/oauth2/v2.0/token')) return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
  bodies.push(String(init.body));
  const now = Math.floor(Date.now() / 1000), claims = { aud: CLIENT, iss: `https://login.microsoftonline.com/${HOME}/v2.0`, tid: HOME, oid: 'o', sub: 's', iat: now, nbf: now, exp: now + 3600, nonce, roles: ['Guardian.Owner'], ver: '2.0' };
  return new Response(JSON.stringify({ token_type: 'Bearer', scope: 'openid profile', expires_in: 3600, access_token: 'a', id_token: `${part({ alg: 'RS256', typ: 'JWT' })}.${part(claims)}.x`, client_info: part({ uid: 'o', utid: HOME }) }), { headers: { 'content-type': 'application/json' } });
}));

describe('code exchange with the Microsoft library', () => {
  beforeEach(() => {
    bodies = []; vi.resetModules();
    for (const [k, v] of Object.entries({ GUARDIAN_BASE_URL: 'http://localhost:3200', ENTRA_HOME_TENANT_ID: HOME, ENTRA_SIGNIN_CLIENT_ID: CLIENT, ENTRA_SIGNIN_CLIENT_SECRET: 'not-a-real-secret' })) vi.stubEnv(k, v);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it.each(['auth', 'connect'] as const)('accepts the nonce we sent: %s', async (kind) => {
    tokenEndpoint('expected'); const { redeem } = await import('@/server/entra');
    expect(await redeem(kind, 'code', 'verifier', 'expected')).toMatchObject({ tid: HOME, nonce: 'expected', roles: ['Guardian.Owner'] });
    expect(bodies[0]).toContain('code_verifier=verifier');
  });
  it.each(['other', undefined])('refuses a token with nonce %s', async (nonce) => {
    tokenEndpoint(nonce); const { redeem } = await import('@/server/entra');
    await expect(redeem('auth', 'code', 'verifier', 'expected')).rejects.toMatchObject({ errorCode: 'nonce_mismatch' });
  });
});
