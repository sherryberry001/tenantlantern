import { ownerReview, reviewToXlsx } from '@lantern/core';
import { allow } from '@/server/rate-limit';
import { audit, datasetsOf, latest, settingsOf } from '@/server/repo';
import { requireTenant } from '@/server/session';

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'owner';
/** The list one owner has to answer, as an Excel file. */
export async function GET(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const c = await requireTenant((await params).tenantId), owner = new URL(req.url).searchParams.get('owner') ?? '';
  if (!allow(`report:${c.viewer.id}`, 30)) return new Response('Too many reports. Wait a minute.', { status: 429 });
  return c.run(async (tx) => {
    const l = await latest(tx), d = l && (await datasetsOf(tx, l.assessment.id));
    if (!d) return new Response('Run an assessment first.', { status: 409 });
    const r = ownerReview(d, owner, l.assessment.assessedAt, settingsOf(c.tenant.settings).inactiveUserDays);
    if (!r) return new Response('Not found', { status: 404 });
    await audit(tx, { workspaceId: c.viewer.workspaceId, tenantId: c.tenant.id, actor: c.viewer.name, action: 'review.exported', detail: r.owner.name });
    return new Response(new Uint8Array(reviewToXlsx(r)), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="access-review-${slug(r.owner.name)}-${l.assessment.assessedAt.toISOString().slice(0, 10)}.xlsx"`, 'cache-control': 'private, no-store' } });
  });
}
