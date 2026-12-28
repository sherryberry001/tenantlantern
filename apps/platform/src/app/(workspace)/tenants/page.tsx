import { toCsv } from '@guardian/core';
import { Button, buttonClass, Empty, Meter, Notice, PageHeader, Panel } from '@guardian/ui';
import { Building2, Download, Plus } from 'lucide-react';
import Link from 'next/link';
import { PrintButton } from '@/components/print-button';
import { ago } from '@/components/shared';
import { inTenant } from '@/db/client';
import { isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { assessment, history } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { requireViewer } from '@/server/session';

const ERRORS: Record<string, string> = { state: 'The connection took too long or was started in another browser. Try again.', not_admin: 'Sign in with a Global Administrator or Privileged Role Administrator of the tenant you want to connect.', consent: 'Admin consent was not given, so the tenant was not connected.', not_allowed: 'Connecting tenants needs the admin role, and is not possible in demo mode.' };
export const metadata = { title: 'All tenants' };
export default async function Tenants({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const v = await requireViewer(), db = await getDb(), { error } = await searchParams, demo = isDemo();
  // One isolated transaction per tenant. There is no query that spans tenants.
  const rows = await Promise.all(v.tenants.map((t) => inTenant(db, { workspaceId: v.workspaceId, tenantId: t.id }, async (tx) => ({ t, a: await assessment(tx), first: (await history(tx)).at(-1) }))));
  const csv = toCsv([['Tenant', 'Domain', 'Security', 'Coverage', 'Copilot', 'Critical', 'High', 'Medium', 'Low', 'Assessed'], ...rows.map(({ t, a }) => [t.name, t.domain, a?.scores.overall, a?.scores.coverage, a?.scores.copilot, a?.scores.severity.critical, a?.scores.severity.high, a?.scores.severity.medium, a?.scores.severity.low, a?.assessedAt.toISOString()])]);
  return (
    <>
      <PageHeader title="All tenants" lead={`${rows.length} ${rows.length === 1 ? 'tenant' : 'tenants'} you have access to, compared on their latest assessment.`}>
        {rows.length > 0 && <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="tenant-comparison.csv" className={buttonClass()}><Download />Comparison CSV</a>}
        {rows.length > 0 && <PrintButton />}
        {!demo && atLeast(v.role, 'admin') && <form action="/api/connect/start" method="post"><Button type="submit" variant="primary"><Plus />Connect tenant</Button></form>}
      </PageHeader>
      {error && <div className="mb-4"><Notice tone="high">{ERRORS[error] ?? 'The tenant could not be connected. Check the server log.'}</Notice></div>}
      {rows.length ? <Panel bodyClass="p-0"><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tenant comparison"><table className="w-full text-left text-sm"><thead><tr className="border-b text-ink-2">{['Tenant', 'Security', 'Copilot readiness', 'Critical', 'High', 'Coverage', 'Since first', 'Assessed'].map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{rows.map(({ t, a, first }) => { const s = a?.scores, d = s?.overall != null && first?.scores.overall != null ? s.overall - first.scores.overall : null; return (
        <tr key={t.id} className="border-b last:border-0 hover:bg-hover"><td className="px-4 py-3"><Link href={`/t/${t.id}`} className="font-medium hover:underline">{t.name}</Link><span className="block text-xs text-ink-3">{t.domain}</span></td>{[s?.overall, s?.copilot].map((x, i) => <td key={i} className="min-w-36 px-4 py-3"><span className="mb-1 block font-medium tabular-nums">{x ?? 'Not assessed'}</span><Meter value={x ?? null} label={i ? 'Copilot readiness' : 'Security'} /></td>)}<td className="px-4 py-3"><span className={s?.severity.critical ? 'font-semibold text-critical tabular-nums' : 'tabular-nums'}>{s?.severity.critical ?? ''}</span></td><td className="px-4 py-3 tabular-nums">{s?.severity.high ?? ''}</td><td className="px-4 py-3 tabular-nums">{s ? `${s.coverage}%` : ''}</td><td className="px-4 py-3 tabular-nums">{d === null ? '' : d > 0 ? `+${d}` : d}</td><td className="px-4 py-3 whitespace-nowrap text-ink-2">{a ? ago(a.assessedAt) : 'Never'}</td></tr>); })}</tbody></table></div></Panel>
        : <Panel><Empty icon={Building2} title="No tenants yet">{atLeast(v.role, 'admin') ? 'Connect your first Microsoft 365 tenant. An administrator of that tenant signs in and approves read-only access.' : 'Ask an owner to give you access to a tenant.'}</Empty></Panel>}
      {demo && <div className="mt-4"><Notice title="Demo mode">These organisations are fictional. Real tenants can only be connected when Guardian runs in live mode.</Notice></div>}
    </>
  );
}
