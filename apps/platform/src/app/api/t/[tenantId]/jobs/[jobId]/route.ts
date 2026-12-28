import { job } from '@/server/repo';
import { requireTenant } from '@/server/session';

export async function GET(_: Request, { params }: { params: Promise<{ tenantId: string; jobId: string }> }) {
  const p = await params, c = await requireTenant(p.tenantId);
  if (!/^[0-9a-f-]{36}$/i.test(p.jobId)) return new Response(null, { status: 404 });
  const j = await c.run((tx) => job(tx, p.jobId));
  return j ? Response.json({ status: j.status, progress: j.progress, attempts: j.attempts, waiting: j.status === 'queued' && j.attempts > 0 }) : new Response(null, { status: 404 });
}
