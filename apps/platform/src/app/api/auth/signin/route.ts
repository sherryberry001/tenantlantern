import { isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { startSignIn } from '@/server/entra';
import { newBinding, to } from '@/server/flow';

export async function GET() {
  if (isDemo()) return to('/');
  return Response.redirect(await startSignIn(await getDb(), 'auth', await newBinding()), 303);
}
