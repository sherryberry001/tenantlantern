import { isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { startSignIn } from '@/server/entra';
import { newBinding, sameOrigin, to } from '@/server/flow';
import { atLeast } from '@/server/roles';
import { requireViewer } from '@/server/session';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response('Forbidden', { status: 403 });
  const v = await requireViewer();
  if (isDemo() || !atLeast(v.role, 'admin')) return to('/tenants?error=not_allowed');
  return Response.redirect(await startSignIn(await getDb(), 'connect', await newBinding(), { userId: v.id }), 303);
}
