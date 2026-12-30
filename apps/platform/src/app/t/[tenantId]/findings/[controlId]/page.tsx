import { CATEGORY_LABELS, CONTROL_BY_ID, DATASETS, hasScript, whatIfFor } from '@lantern/core';
import { buttonClass, Mono, Panel, Pill, Severity, StatusPill } from '@lantern/ui';
import { and, desc, eq } from 'drizzle-orm';
import { AppWindow, Building2, DoorOpen, ExternalLink, FlaskConical, Mail, ShieldQuestion, TerminalSquare, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/data-table';
import { RemediationPanel } from '@/components/remediation-panel';
import { when } from '@/components/shared';
import { assessments, remediation, results as resultRows, tenantAccess, users } from '@/db/schema';
import { events } from '@/server/repo';
import { loadTenant, NoAssessment } from '@/server/view';

export default async function Finding({ params }: { params: Promise<{ tenantId: string; controlId: string }> }) {
  const { controlId } = await params, c = CONTROL_BY_ID.get(controlId);
  if (!c) notFound();
  const v = await loadTenant(params), r = v.latest?.results.find((x) => x.controlId === controlId);
  if (!v.latest || !r) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const x = await v.c.run(async (tx) => ({
    work: (await tx.select().from(remediation).where(eq(remediation.controlId, controlId)))[0] ?? null, log: await events(tx, controlId),
    people: await tx.select({ id: users.id, name: users.name }).from(users).innerJoin(tenantAccess, and(eq(tenantAccess.userId, users.id), eq(tenantAccess.tenantId, v.c.tenant.id))).orderBy(users.name),
    past: await tx.select({ status: resultRows.status, summary: resultRows.summary, at: assessments.assessedAt }).from(resultRows).innerJoin(assessments, eq(assessments.id, resultRows.assessmentId)).where(eq(resultRows.controlId, controlId)).orderBy(desc(assessments.assessedAt)).limit(12),
  }));
  const chains = v.graph?.chains.filter((k) => k.controlIds.includes(controlId)) ?? [], open = r.status === 'FAIL' || r.status === 'WARNING';
  const before = x.past.slice(1).find((p) => p.status !== r.status);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-ink-3"><Link href={`${v.base}/findings`} className="hover:text-ink hover:underline">Security scanner</Link><span className="mx-1.5">/</span><span>{c.id}</span></nav>
      <h1 className="text-xl font-semibold">{c.title}</h1>
      <div className="mt-2 mb-5 flex flex-wrap items-center gap-x-4 gap-y-2"><StatusPill status={r.status} /><Severity level={c.severity} /><span className="text-sm text-ink-2">{CATEGORY_LABELS[c.category]}</span><Mono>{c.id}</Mono></div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <Panel title="Result" note={`Assessed ${when(r.assessedAt)}`}>
            <p className="text-base font-medium">{r.summary}</p>
            <p className="mt-2 text-ink-2">{c.description} {c.rationale}</p>
            {r.evidence.length > 0 && <><h3 className="mt-4 mb-1 text-sm font-semibold">Evidence</h3><table className="w-full text-sm"><thead className="sr-only"><tr><th>Evidence</th><th>Value</th><th>Source</th></tr></thead><tbody>{r.evidence.map((e, i) => <tr key={i} className="border-b last:border-0"><td className="py-1.5 pr-3 text-ink-2">{e.label}</td><td className="py-1.5 pr-3 font-medium">{typeof e.value === 'boolean' ? (e.value ? 'Yes' : 'No') : e.value}</td><td className="hidden py-1.5 text-right text-ink-3 sm:table-cell">{DATASETS[e.dataset].label}</td></tr>)}</tbody></table></>}
            {before && <p className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3 text-sm text-ink-2">Before: <StatusPill status={before.status} /> {before.summary} ({when(before.at)})</p>}
          </Panel>
          {r.affected.length > 0 && <section><h2 className="mb-2 text-sm font-semibold">Affected objects</h2><DataTable name={`${c.id}-affected`} columns={[{ key: 'name', label: 'Name' }, { key: 'type', label: 'Type', filter: new Set(r.affected.map((a) => a.type)).size > 1 }, { key: 'detail', label: 'Detail', wide: true }]} rows={r.affected.slice(0, 5000).map((a, i) => ({ id: `${a.id}-${i}`, cells: { name: a.name, type: a.type, detail: a.detail ?? null } }))} /></section>}
          <Panel title="How to fix it" action={<span className="flex flex-wrap gap-2">{open && whatIfFor(c.id) && <Link href={`${v.base}/what-if?change=${whatIfFor(c.id)}`} className={buttonClass()}><FlaskConical />Who is affected</Link>}{open && ['CA-001', 'CA-003', 'CA-006'].includes(c.id) && <Link href={`${v.base}/identity?view=protection`} className={buttonClass()}><ShieldQuestion />Who is not protected</Link>}{open && c.id === 'SP-008' && <Link href={`${v.base}/graph?view=owners`} className={buttonClass()}><UserPlus />Who could own them</Link>}{open && ['ID-003', 'ID-008', 'SP-003'].includes(c.id) && <Link href={`${v.base}/graph?view=outside`} className={buttonClass()}><Building2 />Which companies</Link>}{open && c.id === 'SP-007' && <Link href={`${v.base}/sharepoint?view=open`} className={buttonClass()}><DoorOpen />Which to close first</Link>}{open && c.category === 'email' && <Link href={`${v.base}/email`} className={buttonClass()}><Mail />What to publish</Link>}{open && ['APP-004', 'APP-007'].includes(c.id) && <Link href={`${v.base}/identity?view=app-review`} className={buttonClass()}><AppWindow />Which are used</Link>}{hasScript(c.id) && <Link href={`${v.base}/scripts?control=${c.id}`} className={buttonClass()}><TerminalSquare />PowerShell script</Link>}</span>}>
            <p className="font-medium">{c.remediation.summary}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-2">{c.remediation.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <dl className="mt-4 grid gap-3 border-t pt-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]"><div><dt className="text-ink-3">Impact on users</dt><dd>{c.remediation.impact}</dd></div><div><dt className="text-ink-3">Effort</dt><dd className="capitalize">{c.remediation.effort}</dd></div></dl>
            <ul className="mt-3 space-y-1 border-t pt-3">{c.references.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-accent hover:underline">{l.title}<ExternalLink className="size-3.5" /></a></li>)}</ul>
          </Panel>
          {chains.length > 0 && <Panel title="Part of combined risks" note="Fixing this control breaks these combinations."><ul className="space-y-3">{chains.map((k) => <li key={k.id}><Link href={`${v.base}/graph?risk=${encodeURIComponent(k.id)}`} className="font-medium hover:underline">{k.title}</Link><p className="text-sm text-ink-2">{k.why}</p></li>)}</ul></Panel>}
          <Panel title="Requirements"><dl className="space-y-2 text-sm">{c.datasets.map((k) => <div key={k} className="flex flex-wrap items-center justify-between gap-2"><dt>{DATASETS[k].label}{DATASETS[k].licence && <span className="text-ink-3"> ({DATASETS[k].licence})</span>}</dt><dd className="flex flex-wrap gap-1">{DATASETS[k].permissions.map((p) => <Mono key={p} className="rounded bg-muted-soft px-1.5 py-0.5">{p}</Mono>)}</dd></div>)}{c.licence && <div className="flex justify-between"><dt>Licence</dt><dd>{c.licence}</dd></div>}</dl><div className="mt-3 flex flex-wrap gap-1 border-t pt-3">{c.frameworks.map((f) => <Pill key={f.framework + f.ref}>{f.framework} {f.ref}</Pill>)}</div></Panel>
        </div>
        <RemediationPanel tenantId={v.c.tenant.id} controlId={c.id} open={open} demo={v.c.tenant.mode === 'demo'} simulated={(v.c.tenant.settings.demoFixes ?? []).includes(c.id)} jobId={v.jobId} viewer={{ id: v.c.viewer.id, role: v.c.viewer.role }}
          work={x.work && { status: x.work.status, assigneeId: x.work.assigneeId, dueDate: x.work.dueDate, requestedBy: x.work.requestedBy, acceptedUntil: x.work.acceptedUntil }} people={x.people} events={x.log.map((e) => ({ id: e.id, actor: e.actor, body: e.body, kind: e.kind, at: when(e.createdAt) }))} />
      </div>
    </>
  );
}
