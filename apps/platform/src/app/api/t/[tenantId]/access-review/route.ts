import { askedAlready, MAX_LISTS, ownerReview, ownerReviews, ownersToAsk, reviewBundle, reviewOverview, reviewToXlsx, sinceLast } from '@lantern/core';
import { allow } from '@/server/rate-limit';
import { audit, datasetsOf, lastAnswers, latest, reviews, settingsOf } from '@/server/repo';
import { requireTenant } from '@/server/session';

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'owner';
const file = (body: Uint8Array, type: string, name: string) => new Response(new Uint8Array(body), { headers: { 'content-type': type, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store' } });
/** The list one owner has to answer, as an Excel file. With owner=all, the lists and messages of everyone who has not been asked, or is due again. */
export async function GET(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const c = await requireTenant((await params).tenantId), owner = new URL(req.url).searchParams.get('owner') ?? '';
  if (!allow(`report:${c.viewer.id}`, 30)) return new Response('Too many reports. Wait a minute.', { status: 429 });
  return c.run(async (tx) => {
    const l = await latest(tx), d = l && (await datasetsOf(tx, l.assessment.id));
    if (!d) return new Response('Run an assessment first.', { status: 409 });
    const at = l.assessment.assessedAt, days = settingsOf(c.tenant.settings).inactiveUserDays, lang = c.tenant.settings.messageLanguage ?? 'en', day = at.toISOString().slice(0, 10), log = (detail: string) => audit(tx, { workspaceId: c.viewer.workspaceId, tenantId: c.tenant.id, actor: c.viewer.name, action: 'review.exported', detail });
    if (owner === 'all') {
      const o = reviewOverview(d, at, days), one = ownerReviews(d, at, days), ask = o ? ownersToAsk(o, askedAlready(d, at, await reviews(tx), new Date().toISOString().slice(0, 10), c.tenant.settings.reviewMonths)).slice(0, MAX_LISTS).map((x) => x.id) : [];
      const last = await lastAnswers(tx, ask), lists = ask.flatMap((x) => { const r = one(x); return r ? [sinceLast(r, last.get(x))] : []; });
      if (!lists.length) return new Response('Nobody left to ask', { status: 404 });
      await log(`${lists.length} owners`);
      return file(reviewBundle(lists, at, lang), 'application/zip', `access-reviews-${day}.zip`);
    }
    const plain = ownerReview(d, owner, at, days), r = plain && sinceLast(plain, (await lastAnswers(tx, [owner])).get(owner));
    if (!r) return new Response('Not found', { status: 404 });
    await log(r.owner.name);
    return file(reviewToXlsx(r, lang), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `access-review-${slug(r.owner.name)}-${day}.xlsx`);
  });
}
