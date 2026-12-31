import 'server-only';
import { accessChanges, compareResults, CONTROL_BY_ID, credentialsToTell, ENGINE_VERSION, isSettled, reviewStatus, runAssessment, summarise, type Datasets, whenDue } from '@lantern/core';
import { and, eq, inArray, lt } from 'drizzle-orm';
import { inTenant, type Db } from '@/db/client';
import { accessReviewRounds, accessReviews, assessments, remediation, remediationEvents, results, tenants } from '@/db/schema';
import { CHANGE_DAYS, datasetsOf, forgetChanges, latest, MAX_SAVED, notify, reviews, saveChanges, saveSettings, settingsOf } from './repo';

export interface Scope { workspaceId: string; tenantId: string }

/** Evaluates evidence and stores everything derived from it in one transaction. */
export async function storeAssessment(db: Db, scope: Scope, datasets: Datasets, now: Date, trigger: 'manual' | 'scheduled' | 'seed'): Promise<string> {
  return inTenant(db, scope, async (tx) => {
    const { tenantId } = scope;
    const [t] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
    if (!t) throw new Error('The tenant no longer exists.');
    const prev = await latest(tx);
    const list = runAssessment(datasets, now, settingsOf(t.settings));
    const [a] = await tx.insert(assessments).values({
      tenantId, trigger, engineVersion: ENGINE_VERSION, scores: summarise(list), datasets, assessedAt: now,
      datasetStatus: Object.fromEntries(Object.values(datasets).map((d) => [d.key, { status: d.status, detail: d.detail, collectedAt: d.collectedAt }])) as typeof assessments.$inferInsert.datasetStatus,
    }).returning({ id: assessments.id });
    await tx.insert(results).values(list.map((r) => ({ tenantId, assessmentId: a!.id, controlId: r.controlId, status: r.status, summary: r.summary, evidence: r.evidence, affected: r.affected })));

    /* Raw evidence contains names. Keep it for the current and previous run only; results stay for trends. */
    const keep = [a!.id, ...(prev ? [prev.assessment.id] : [])];
    const all = await tx.select({ id: assessments.id }).from(assessments);
    const old = all.map((x) => x.id).filter((id) => !keep.includes(id));
    if (old.length) await tx.update(assessments).set({ datasets: null }).where(inArray(assessments.id, old));
    if (t.settings.retentionDays) await tx.delete(assessments).where(lt(assessments.assessedAt, new Date(now.getTime() - t.settings.retentionDays * 86_400_000)));

    if (t.settings.retentionDays) await tx.delete(accessReviewRounds).where(lt(accessReviewRounds.answeredAt, new Date(now.getTime() - t.settings.retentionDays * 86_400_000)));
    if (t.settings.retentionDays) await tx.delete(accessReviews).where(lt(accessReviews.updatedAt, new Date(now.getTime() - t.settings.retentionDays * 86_400_000)));

    /* What changed is saved, since the evidence behind it is not. It has names, so it is never kept without a limit. */
    await forgetChanges(tx, new Date(now.getTime() - (t.settings.retentionDays ?? CHANGE_DAYS) * 86_400_000));
    const evidence = prev && (await datasetsOf(tx, prev.assessment.id)), changed = evidence && accessChanges(evidence, datasets);
    if (changed) {
      await saveChanges(tx, tenantId, prev.assessment.assessedAt, now, changed);
      await tx.update(assessments).set({ changeGaps: [...changed.gaps, ...(changed.changes.length > MAX_SAVED ? [`Only the ${MAX_SAVED.toLocaleString('en-US')} most important changes were saved.`] : [])] }).where(eq(assessments.id, a!.id));
    }

    /* Who was asked follows the same limit. Read again under a lock, since someone can be saving a setting. */
    if (t.settings.retentionDays && t.settings.asked) {
      const [fresh] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).for('update'), limit = now.getTime() - t.settings.retentionDays * 86_400_000;
      await saveSettings(tx, tenantId, { ...fresh!.settings, asked: Object.fromEntries(Object.entries(fresh!.settings.asked ?? {}).filter(([, a]) => new Date(a.answeredAt ?? a.at).getTime() >= limit)) });
    }

    /* Work items follow the evidence */
    const status = new Map(list.map((r) => [r.controlId, r.status]));
    const today = now.toISOString().slice(0, 10);
    for (const w of await tx.select().from(remediation)) {
      const s = status.get(w.controlId);
      let next: typeof w.status | null = null, body = '';
      if (s === 'PASS' && w.status !== 'resolved' && w.status !== 'open') { next = 'resolved'; body = 'The control passes in the latest assessment.'; }
      else if (s === 'PASS' && w.status === 'open') { next = 'resolved'; body = 'The control passes in the latest assessment.'; }
      else if ((s === 'FAIL' || s === 'WARNING') && w.status === 'resolved') { next = 'open'; body = 'The problem is back in the latest assessment.'; }
      else if (w.status === 'risk_accepted' && w.acceptedUntil && w.acceptedUntil <= today) { next = 'open'; body = 'The risk acceptance has expired.'; }
      if (!next) continue;
      await tx.update(remediation).set({ status: next, updatedAt: now, requestedBy: null, acceptedUntil: null }).where(and(eq(remediation.id, w.id)));
      await tx.insert(remediationEvents).values({ tenantId, controlId: w.controlId, actor: 'Lantern', kind: 'status', body, createdAt: now });
    }

    if (trigger !== 'seed' && prev) {
      const base = `/t/${tenantId}`, on = t.settings.notify ?? {};
      const changes = compareResults(prev.results, list);
      // What someone has accepted or marked as not relevant is not news.
      const work = new Map((await tx.select().from(remediation)).map((w) => [w.controlId, w])), fresh = changes.filter((c) => (c.kind === 'new' || c.kind === 'worse') && !isSettled(work.get(c.controlId), today));
      const worse = fresh.filter((c) => c.kind === 'worse' || c.before === 'PASS'), found = fresh.filter((c) => !worse.includes(c)), fixed = changes.filter((c) => c.kind === 'resolved');
      const names = (xs: typeof changes) => xs.slice(0, 3).map((c) => CONTROL_BY_ID.get(c.controlId)!.title).join(', ') + (xs.length > 3 ? ` and ${xs.length - 3} more` : '');
      // The title of a check says how it should be, so what is wrong comes from the result.
      const said = new Map(list.map((r) => [r.controlId, r.summary])), wrong = (xs: typeof changes) => xs.slice(0, 3).map((c) => said.get(c.controlId)).join(' ') + (xs.length > 3 ? ` And ${xs.length - 3} more.` : '');
      if (worse.length && on.newFindings !== false) await notify(tx, { tenantId, kind: 'finding', title: `${worse.length} new or worse ${worse.length === 1 ? 'finding' : 'findings'}`, body: wrong(worse), href: `${base}/history` });
      // It may have been like this all along, so it is not called worse.
      if (found.length && on.newFindings !== false) await notify(tx, { tenantId, kind: 'finding', title: `${found.length} ${found.length === 1 ? 'finding' : 'findings'} in what could not be checked before`, body: wrong(found), href: `${base}/history` });
      if (fixed.length) await notify(tx, { tenantId, kind: 'resolved', title: `${fixed.length} ${fixed.length === 1 ? 'finding' : 'findings'} resolved`, body: names(fixed), href: `${base}/history` });
      const first = changed && on.accessChanges !== false ? changed.changes.filter((c) => c.priority === 'high') : [];
      if (first.length) await notify(tx, { tenantId, kind: 'access', title: `${first.length} ${first.length === 1 ? 'change' : 'changes'} to look at`, body: first.slice(0, 3).map((c) => `${c.what}: ${c.who}`).join(', ') + (first.length > 3 ? ` and ${first.length - 3} more` : ''), href: `${base}/graph?view=changes` });
      // Told once, at the first assessment after the answer. The review page keeps showing it.
      const kept = on.accessChanges === false ? [] : (await reviews(tx)).filter((r) => r.answeredAt && new Date(r.answeredAt) > prev.assessment.assessedAt).flatMap((r) => reviewStatus(datasets, now, r, today).left);
      if (kept.length) await notify(tx, { tenantId, kind: 'access', title: `${kept.length} ${kept.length === 1 ? 'membership' : 'memberships'} an owner said no to ${kept.length === 1 ? 'is' : 'are'} still there`, body: kept.slice(0, 3).map((k) => `${k.person} in ${k.space}`).join(', ') + (kept.length > 3 ? ` and ${kept.length - 3} more` : ''), href: `${base}/graph?view=reviews` });
      const stops = on.expiringCredentials === false ? [] : credentialsToTell(evidence && { at: prev.assessment.assessedAt, applications: evidence.applications }, { at: now, applications: datasets.applications }, settingsOf(t.settings).credentialWarningDays);
      if (stops.length) await notify(tx, { tenantId, kind: 'credential', title: `${stops.length} ${stops.length === 1 ? 'integration' : 'integrations'} can stop, with no newer credential`, body: stops.slice(0, 3).map((x) => `${x.title}: ${x.days < 0 ? `ran out ${whenDue(x.days)}` : `runs out ${whenDue(x.days).toLowerCase()}`}`).join(', ') + (stops.length > 3 ? ` and ${stops.length - 3} more` : ''), href: `${base}/coming-up` });
    }
    return a!.id;
  });
}
