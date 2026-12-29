import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ConfidentialClientApplication, CryptoProvider } from '@azure/msal-node';
import { eq, lt } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { loginStates, type Role } from '@/db/schema';
import { config } from './config';

const LOGIN = 'https://login.microsoftonline.com';
const GLOBAL_ADMIN = '62e90394-69f5-4237-9190-012177145e10', PRIVILEGED_ROLE_ADMIN = 'e8611ab8-c189-46e8-94e1-60213ab1f814';
export const redirectUri = (kind: 'auth' | 'connect') => `${config().LANTERN_BASE_URL}/api/${kind}/callback`;

/* ---------- Single-use state ---------- */
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
/** The browser keeps `binding` in a cookie, so a state from someone else's sign-in is useless. */
export async function createState(db: Db, payload: Record<string, string>, binding: string, now = new Date()): Promise<string> {
  await db.delete(loginStates).where(lt(loginStates.expiresAt, now));
  const state = randomBytes(32).toString('base64url');
  await db.insert(loginStates).values({ stateHash: hash(`${state}.${binding}`), payload, expiresAt: new Date(now.getTime() + 10 * 60_000) });
  return state;
}
export async function consumeState(db: Db, state: string | null, binding: string | undefined, now = new Date()): Promise<Record<string, string> | null> {
  if (!state || !binding) return null;
  const [row] = await db.delete(loginStates).where(eq(loginStates.stateHash, hash(`${state}.${binding}`))).returning();
  return row && row.expiresAt > now ? row.payload : null;
}

/* ---------- Claims ---------- */
export interface Claims { tid?: string; oid?: string; name?: string; preferred_username?: string; nonce?: string; roles?: string[]; wids?: string[] }
const APP_ROLES: Record<string, Role> = { 'Lantern.Owner': 'owner', 'Lantern.Admin': 'admin', 'Lantern.Analyst': 'analyst', 'Lantern.Viewer': 'viewer' };
type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export function checkSignIn(c: Claims, o: { nonce: string; homeTenantId: string }): Checked<{ tid: string; oid: string; name: string; email: string; role: Role }> {
  if (!c.nonce || c.nonce !== o.nonce) return { ok: false, error: 'nonce' };
  if (!c.tid || !c.oid || c.tid.toLowerCase() !== o.homeTenantId.toLowerCase()) return { ok: false, error: 'tenant' };
  const role = (['Lantern.Owner', 'Lantern.Admin', 'Lantern.Analyst', 'Lantern.Viewer'] as const).find((r) => c.roles?.includes(r));
  if (!role) return { ok: false, error: 'role' };
  return { ok: true, value: { tid: c.tid, oid: c.oid, name: c.name ?? 'Unknown', email: c.preferred_username ?? '', role: APP_ROLES[role]! } };
}
/** The person connecting a tenant must sign in to that tenant as an administrator who can consent. */
export function checkTenantAdmin(c: Claims, nonce: string): Checked<{ tid: string; domain: string }> {
  if (!c.nonce || c.nonce !== nonce) return { ok: false, error: 'nonce' };
  if (!c.tid) return { ok: false, error: 'tenant' };
  if (!c.wids?.some((w) => w === GLOBAL_ADMIN || w === PRIVILEGED_ROLE_ADMIN)) return { ok: false, error: 'not_admin' };
  return { ok: true, value: { tid: c.tid.toLowerCase(), domain: c.preferred_username?.split('@')[1] ?? c.tid } };
}

/* ---------- Sign-in application ---------- */
const signInApp = (authority: string) => new ConfidentialClientApplication({ auth: { clientId: config().ENTRA_SIGNIN_CLIENT_ID!, clientSecret: config().ENTRA_SIGNIN_CLIENT_SECRET!, authority: `${LOGIN}/${authority}` } });
export async function startSignIn(db: Db, kind: 'auth' | 'connect', binding: string, extra: Record<string, string> = {}, pick = kind === 'connect') {
  const { verifier, challenge } = await new CryptoProvider().generatePkceCodes();
  const nonce = randomBytes(16).toString('base64url');
  const state = await createState(db, { kind, verifier, nonce, ...extra }, binding);
  return signInApp(kind === 'auth' ? config().ENTRA_HOME_TENANT_ID! : 'organizations').getAuthCodeUrl({ scopes: ['openid', 'profile'], redirectUri: redirectUri(kind), state, nonce, codeChallenge: challenge, codeChallengeMethod: 'S256', prompt: pick ? 'select_account' : undefined });
}
export async function redeem(kind: 'auth' | 'connect', code: string, verifier: string, nonce: string): Promise<Claims> {
  const r = await signInApp(kind === 'auth' ? config().ENTRA_HOME_TENANT_ID! : 'organizations').acquireTokenByCode({ code, codeVerifier: verifier, nonce, scopes: ['openid', 'profile'], redirectUri: redirectUri(kind) });
  return r.idTokenClaims as Claims;
}

/* ---------- Collector application ---------- */
export const adminConsentUrl = (tid: string, state: string) => `${LOGIN}/${encodeURIComponent(tid)}/v2.0/adminconsent?${new URLSearchParams({ client_id: config().ENTRA_COLLECTOR_CLIENT_ID!, scope: 'https://graph.microsoft.com/.default', redirect_uri: redirectUri('connect'), state })}`;
const collectors = new Map<string, ConfidentialClientApplication>();
/** App-only token from the tenant's own authority. MSAL keeps it in memory; it is never stored or logged. */
export async function collectorToken(tid: string, fresh = false): Promise<string> {
  let app = collectors.get(tid);
  if (!app) {
    const pem = readFileSync(config().ENTRA_COLLECTOR_CERT_PATH!, 'utf8');
    app = new ConfidentialClientApplication({ auth: { clientId: config().ENTRA_COLLECTOR_CLIENT_ID!, authority: `${LOGIN}/${tid}`, clientCertificate: { thumbprintSha256: config().ENTRA_COLLECTOR_CERT_THUMBPRINT!, privateKey: pem } } });
    collectors.set(tid, app);
  }
  const r = await app.acquireTokenByClientCredential({ scopes: ['https://graph.microsoft.com/.default'], skipCache: fresh });
  if (!r) throw new Error('No token was issued.');
  return r.accessToken;
}
/**
 * Permissions are fixed when a token is issued, and new consent takes a moment to reach Microsoft's token service.
 * Every assessment starts with a new token, so it never runs on permissions from before a change.
 */
export async function prepareCollector(tid: string, issue: typeof collectorToken = collectorToken): Promise<void> {
  let roles: unknown;
  try { roles = JSON.parse(Buffer.from((await issue(tid, true)).split('.')[1] ?? '', 'base64url').toString()).roles; }
  catch (e) { if (e instanceof SyntaxError) return; throw e; } // the token format is not guaranteed; Graph then gives the answer
  if (!Array.isArray(roles) || !roles.length) throw new Error('Microsoft has not activated the approved permissions yet. This can take a few minutes after consent.');
}
