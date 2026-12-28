import { analyseLicences, licensedButUnused, overlappingLicences, prioritise, CONTROL_BY_ID } from '@guardian/core';
import { PageHeader, Panel } from '@guardian/ui';
import { DataTable } from '@/components/data-table';
import { LicenceCalculator } from '@/components/licence-calculator';
import { DataGaps, day, FindingList } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Licences' };
export default async function Licences({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params), d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const users = d.users.data ?? [], skus = d.skus.data ?? [], a = analyseLicences(users, skus, v.c.tenant.settings.prices ?? {}, v.now, v.settings.inactiveUserDays), name = new Map(a.rows.map((r) => [r.skuId, r.name]));
  const over = new Map<string, string[]>(); for (const o of overlappingLicences(users, skus)) over.set(o.user.id, [...(over.get(o.user.id) ?? []), o.reason]);
  const idle = new Set(licensedButUnused(users, v.now, v.settings.inactiveUserDays).map((u) => u.id)), review = users.filter((u) => idle.has(u.id) || over.has(u.id));
  return (
    <>
      <PageHeader title="Licences" lead="What you pay for, what is used, and what you could reclaim. Guardian never removes a licence." />
      <DataGaps a={v.latest.assessment} keys={['skus', 'users']} />
      <LicenceCalculator key={JSON.stringify(v.c.tenant.settings.prices)} tenantId={v.c.tenant.id} canEdit={v.canEdit} currency={v.c.tenant.settings.currency ?? 'USD'} rows={a.rows} />
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <section><h2 className="mb-2 text-sm font-semibold">Accounts to review</h2><DataTable name="licence-review" columns={[{ key: 'name', label: 'Account' }, { key: 'why', label: 'Reason', kind: 'tags', filter: true }, { key: 'lic', label: 'Licences', kind: 'tags' }, { key: 'last', label: 'Last sign-in', kind: 'date' }]} rows={review.slice(0, 5000).map((u) => ({ id: u.id, sub: u.userPrincipalName, cells: { name: u.displayName, why: [...(!u.accountEnabled ? ['Disabled'] : idle.has(u.id) ? ['Inactive'] : []), ...(over.get(u.id) ?? [])], lic: u.assignedSkuIds.map((s) => name.get(s)).filter((x): x is string => !!x), last: day(u.lastSignIn) } }))} /></section>
        <Panel title="Findings"><FindingList results={prioritise(v.latest.results.filter((r) => CONTROL_BY_ID.get(r.controlId)!.category === 'licensing'))} base={v.base} /></Panel>
      </div>
    </>
  );
}
