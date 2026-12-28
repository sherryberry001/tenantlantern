import { inWorkspace } from '@/db/client';
import { getDb } from '@/server/db';
import { sameOrigin, to } from '@/server/flow';
import { audit } from '@/server/repo';
import { getViewer, session } from '@/server/session';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response('Forbidden', { status: 403 });
  const v = await getViewer();
  if (v) await inWorkspace(await getDb(), v.workspaceId, (tx) => audit(tx, { workspaceId: v.workspaceId, tenantId: null, actor: v.name, action: 'auth.signed_out' }));
  (await session()).destroy();
  return to('/sign-in');
}
