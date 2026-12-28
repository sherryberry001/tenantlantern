import { buildRiskGraph } from '@guardian/core';
import { z } from 'zod';
import { answer } from '@/server/ai';
import { sameOrigin } from '@/server/flow';
import { allow } from '@/server/rate-limit';
import { audit, datasetsOf, latest, settingsOf } from '@/server/repo';
import { requireTenant } from '@/server/session';

export async function POST(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  if (!sameOrigin(req)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const c = await requireTenant((await params).tenantId);
  if (!c.viewer.aiEnabled) return Response.json({ error: 'Guardian AI is turned off for this workspace.' }, { status: 403 });
  if (!allow(`ai:${c.viewer.id}`, 20)) return Response.json({ error: 'Too many questions. Wait a minute.' }, { status: 429 });
  const body = z.object({ question: z.string().trim().min(2).max(1000) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Write a question of up to 1000 characters.' }, { status: 400 });
  const ctx = await c.run(async (tx) => {
    const l = await latest(tx), d = l ? await datasetsOf(tx, l.assessment.id) : null;
    await audit(tx, { workspaceId: c.viewer.workspaceId, tenantId: c.tenant.id, actor: c.viewer.name, action: 'assistant.asked' });
    return { results: l?.results ?? [], chains: l && d ? buildRiskGraph(d, l.assessment.assessedAt, settingsOf(c.tenant.settings)).chains : [], assessedAt: l?.assessment.assessedAt.toISOString() ?? '' };
  });
  return Response.json(await answer(body.data.question, ctx));
}
