import { analyseLicences, licenceNeed, licencePlan, prioritise, CONTROL_BY_ID } from '@lantern/core';
import { PageHeader, Panel } from '@lantern/ui';
import { LicenceCalculator } from '@/components/licence-calculator';
import { LicencePlanView } from '@/components/licence-plan-view';
import { DataGaps, FindingList } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Licences' };
export default async function Licences({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ need?: string; product?: string }> }) {
  const v = await loadTenant(params), sp = await searchParams, d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const users = d.users.data ?? [], skus = d.skus.data ?? [], a = analyseLicences(users, skus, v.c.tenant.settings.prices ?? {}, v.now, v.settings.inactiveUserDays), plan = licencePlan(d, v.now, v.settings.inactiveUserDays, v.c.tenant.settings.prices ?? {});
  const asked = { sku: typeof sp.product === 'string' ? sp.product : '', count: typeof sp.need === 'string' ? sp.need : '' };
  return (
    <>
      <PageHeader title="Licences" lead="What you pay for, what is used, and what you could reclaim. Lantern never removes a licence." />
      <DataGaps a={v.latest.assessment} keys={['skus', 'users']} />
      <LicenceCalculator key={JSON.stringify(v.c.tenant.settings.prices)} tenantId={v.c.tenant.id} canEdit={v.canEdit} currency={v.c.tenant.settings.currency ?? 'USD'} rows={a.rows} />
      {plan && <LicencePlanView plan={plan} need={asked.count ? licenceNeed(plan, asked.sku, Number(asked.count)) : null} asked={asked} currency={v.c.tenant.settings.currency ?? 'USD'} />}
      <Panel className="mt-4" title="Findings"><FindingList results={prioritise(v.latest.results.filter((r) => CONTROL_BY_ID.get(r.controlId)!.category === 'licensing'))} base={v.base} /></Panel>
    </>
  );
}
