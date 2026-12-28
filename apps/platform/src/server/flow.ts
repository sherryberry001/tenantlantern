import 'server-only';
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { config } from './config';

/** Ties an OAuth round trip to the browser that started it. */
export async function newBinding() {
  const v = randomBytes(24).toString('base64url');
  (await cookies()).set('guardian_flow', v, { httpOnly: true, sameSite: 'lax', secure: config().GUARDIAN_BASE_URL.startsWith('https://'), path: '/api', maxAge: 600 });
  return v;
}
export const binding = async () => (await cookies()).get('guardian_flow')?.value;
export const to = (path: string) => Response.redirect(`${config().GUARDIAN_BASE_URL}${path}`, 303);
export const sameOrigin = (r: Request) => r.headers.get('origin') === new URL(config().GUARDIAN_BASE_URL).origin;
