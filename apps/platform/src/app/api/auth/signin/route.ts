import { isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { startSignIn } from '@/server/entra';
import { newBinding, to } from '@/server/flow';

export async function GET(req: Request) {
  if (isDemo()) return to('/');
  // After a refusal Microsoft would silently use the same account again, so let the person choose.
  const pick = new URL(req.url).searchParams.has('switch');
  return Response.redirect(await startSignIn(await getDb(), 'auth', await newBinding(), {}, pick), 303);
}
