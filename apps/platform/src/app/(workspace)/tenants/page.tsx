import { attention, briefingBaseline, type FleetTenant, sharedProblems, toCsv } from '@lantern/core';
import { Button, buttonClass, cn, Empty, Meter, Notice, PageHeader, Panel, Severity } from '@lantern/ui';
import { Building2, Download, Plus } from 'lucide-react';
import Link from 'next/link';
import { PrintButton } from '@/components/print-button';
import { ago } from '@/components/shared';
import { inTenant } from '@/db/client';
import { isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { history, jobHistory, resultsOf, reviews, schedule, workItems } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { requireViewer } from '@/server/session';

const ERRORS: Record<string, string> = { state: 'The connection took too long or was started in another browser. Try again.', not_admin: 'Sign in with a Global Administrator or Privileged Role Administrator of the tenant you want to connect.', consent: 'Admin consent was not given, so the tenant was not connected.', not_allowed: 'Connecting tenants needs the admin role, and is not possible in demo mode.' };
const EVERY = { daily: 1, weekly: 7, monthly: 31 } as const, TONE = { critical: 'bg-critical', medium: 'bg-medium', muted: 'bg-ink-3' } as const, SHOW = 6;
export const metadata = { title: 'All tenants' };
export default async function Tenants({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const v = await requireViewer(), db = await getDb(), { error } = await searchParams, demo = isDemo(), now = new Date();
  // One isolated transaction per tenant. There is no query that spans tenants.
  const rows = await Promise.all(v.tenants.map((t) => inTenant(db, { workspaceId: v.workspaceId, tenantId: t.id }, async (tx) => {
    const list = await history(tx, 200), a = list[0] ?? null, base = briefingBaseline(list, 7), s = await schedule(tx), today = now.toISOString().slice(0, 10);
    const f: FleetTenant = {
      id: t.id, name: t.name, assessedAt: a?.assessedAt ?? null, failed: (await jobHistory(tx))[0]?.status === 'failed', every: s?.enabled ? EVERY[s.cadence] : null, coverage: a?.scores.coverage ?? 0,
      results: a ? await resultsOf(tx, a) : [], before: base ? { at: base.assessedAt, results: await resultsOf(tx, base) } : null, work: (await workItems(tx)).map((w) => ({ controlId: w.controlId, status: w.status, assignee: null, dueDate: w.dueDate, acceptedUntil: w.acceptedUntil })),
      lateReviews: (await reviews(tx)).filter((r) => !r.answeredAt && r.dueDate && r.dueDate < today).length,
    };
    return { t, a, first: list.at(-1), f, why: attention(f, now) };
  })));
  const weight = (r: (typeof rows)[number]) => r.why.reduce((n, x) => n + x.weight, 0) + (r.why[0]?.weight ?? 0) * 10, first = rows.filter((r) => r.why.length).sort((a, b) => weight(b) - weight(a) || a.t.name.localeCompare(b.t.name)), calm = rows.filter((r) => !r.why.length), shared = sharedProblems(rows.map((r) => r.f), now);
  const csv = toCsv([['Tenant', 'Domain', 'Security', 'Coverage', 'Copilot', 'Critical', 'High', 'Medium', 'Low', 'Assessed'], ...rows.map(({ t, a }) => [t.name, t.domain, a?.scores.overall, a?.scores.coverage, a?.scores.copilot, a?.scores.severity.critical, a?.scores.severity.high, a?.scores.severity.medium, a?.scores.severity.low, a?.assessedAt.toISOString()])]);
  return (
    <>
      <PageHeader title="All tenants" lead={`${rows.length} ${rows.length === 1 ? 'tenant' : 'tenants'} you have access to, compared on their latest assessment.`}>
        {rows.length > 0 && <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="tenant-comparison.csv" className={buttonClass()}><Download />Comparison CSV</a>}
        {rows.length > 0 && <PrintButton />}
        {!demo && atLeast(v.role, 'admin') && <form action="/api/connect/start" method="post"><Button type="submit" variant="primary"><Plus />Connect tenant</Button></form>}
      </PageHeader>
      {error && <div className="mb-4"><Notice tone="high">{ERRORS[error] ?? 'The tenant could not be connected. Check the server log.'}</Notice></div>}
      {rows.length > 1 && <Panel title="Start here" note="The tenant that needs someone most comes first." className="mb-4" bodyClass="p-0">
        {first.length > 0 && <ol className="divide-y">{first.slice(0, SHOW).map(({ t, why }) => <li key={t.id} className="grid break-inside-avoid gap-x-6 gap-y-1 px-4 py-3 sm:grid-cols-[14rem_1fr]"><Link href={`/t/${t.id}`} className="font-medium hover:underline">{t.name}</Link><ul className="min-w-0 space-y-1 text-sm">{why.slice(0, 4).map((r) => <li key={r.text} className="flex gap-2"><span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', TONE[r.tone])} /><Link href={`/t/${t.id}${r.path}`} className="min-w-0 hover:underline">{r.text}</Link></li>)}{why.length > 4 && <li className="pl-4 text-ink-3">And {why.length - 4} more.</li>}</ul></li>)}</ol>}
        {first.length > SHOW && <p className="border-t px-4 py-3 text-sm text-ink-3">And {first.length - SHOW} more in the table below.</p>}
        {calm.length > 0 && <p className="border-t px-4 py-3 text-sm text-ink-2">Nothing stands out in {calm.slice(0, 5).map((r) => r.t.name).join(', ')}{calm.length > 5 && ` and ${calm.length - 5} more`}.</p>}
      </Panel>}
      {rows.length ? <Panel title="Compare" bodyClass="p-0"><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tenant comparison"><table className="w-full text-left text-sm"><thead><tr className="border-b text-ink-2">{['Tenant', 'Security', 'Copilot readiness', 'Critical', 'High', 'Coverage', 'Since first', 'Assessed'].map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{rows.map(({ t, a, first }) => { const s = a?.scores, d = s?.overall != null && first?.scores.overall != null ? s.overall - first.scores.overall : null; return (
        <tr key={t.id} className="border-b last:border-0 hover:bg-hover"><td className="px-4 py-3"><Link href={`/t/${t.id}`} className="font-medium hover:underline">{t.name}</Link><span className="block text-xs text-ink-3">{t.domain}</span></td>{[s?.overall, s?.copilot].map((x, i) => <td key={i} className="min-w-36 px-4 py-3"><span className="mb-1 block font-medium tabular-nums">{x ?? 'Not assessed'}</span><Meter value={x ?? null} label={i ? 'Copilot readiness' : 'Security'} /></td>)}<td className="px-4 py-3"><span className={s?.severity.critical ? 'font-semibold text-critical tabular-nums' : 'tabular-nums'}>{s?.severity.critical ?? ''}</span></td><td className="px-4 py-3 tabular-nums">{s?.severity.high ?? ''}</td><td className="px-4 py-3 tabular-nums">{s ? `${s.coverage}%` : ''}</td><td className="px-4 py-3 tabular-nums">{d === null ? '' : d > 0 ? `+${d}` : d}</td><td className="px-4 py-3 whitespace-nowrap text-ink-2">{a ? ago(a.assessedAt) : 'Never'}</td></tr>); })}</tbody></table></div></Panel>
        : <Panel><Empty icon={Building2} title="No tenants yet">{atLeast(v.role, 'admin') ? 'Connect your first Microsoft 365 tenant. An administrator of that tenant signs in and approves read-only access.' : 'Ask an owner to give you access to a tenant.'}</Empty></Panel>}
      {shared.length > 0 && <Panel title="Same problem in several tenants" note="Work out the fix once, then use it in each of them." className="mt-4" bodyClass="p-0">
        <ul className="divide-y">{shared.slice(0, SHOW).map((p) => <li key={p.controlId} className="break-inside-avoid px-4 py-3"><div className="flex items-start justify-between gap-3"><Link href={`/controls/${p.controlId}`} className="font-medium hover:underline">{p.fix}</Link><Severity level={p.severity} /></div><p className="text-sm text-ink-3">Open in {p.tenants.length} of {p.checked} where it could be checked.</p><ul className="mt-1.5 space-y-1 text-sm">{p.tenants.slice(0, 5).map((t) => <li key={t.id} className="text-ink-2"><Link href={`/t/${t.id}/findings/${p.controlId}`} className="font-medium text-ink underline underline-offset-2">{t.name}</Link>: {t.summary}</li>)}{p.tenants.length > 5 && <li className="text-ink-3">And {p.tenants.length - 5} more.</li>}</ul></li>)}</ul>
        {shared.length > SHOW && <p className="border-t px-4 py-3 text-sm text-ink-3">And {shared.length - SHOW} more.</p>}
      </Panel>}
      {demo && <div className="mt-4"><Notice title="Demo mode">These organisations are fictional. Real tenants can only be connected when Lantern runs in live mode.</Notice></div>}
    </>
  );
}
