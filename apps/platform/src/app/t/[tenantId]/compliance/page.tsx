import { CONTROL_BY_ID } from '@guardian/core';
import { buttonClass, Notice, PageHeader } from '@guardian/ui';
import { Download } from 'lucide-react';
import { DataTable } from '@/components/data-table';
import { Tabs } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

const F = { nist: { id: 'NIST-CSF-2.0', label: 'NIST CSF 2.0' }, iso: { id: 'ISO-27001-2022', label: 'ISO 27001:2022' }, gdpr: { id: 'GDPR', label: 'GDPR' } } as const;
export const metadata = { title: 'Compliance' };
export default async function Compliance({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string }> }) {
  const v = await loadTenant(params), sp = await searchParams;
  if (!v.latest) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const key = (sp.view && Object.hasOwn(F, sp.view) ? sp.view : 'nist') as keyof typeof F;
  const rows = (k: keyof typeof F) => v.latest!.results.flatMap((r) => { const c = CONTROL_BY_ID.get(r.controlId)!; return c.frameworks.filter((f) => f.framework === F[k].id).map((f) => ({ id: `${f.ref}-${c.id}`, href: `${v.base}/findings/${c.id}`, cells: { ref: f.ref, title: c.title, id: c.id, status: r.status, summary: r.summary } })); });
  return (
    <>
      <PageHeader title="Compliance evidence" lead="Technical results grouped by the framework reference they can support."><a href={`/api${v.base}/reports/compliance.pdf`} className={buttonClass()}><Download />PDF report</a></PageHeader>
      <div className="mb-4"><Notice title="Evidence, not certification">These results can support an audit, but they do not show that you are compliant. The mapping is made by the project and has not been reviewed by the framework owners. A CIS mapping is not included until the redistribution terms are confirmed.</Notice></div>
      <Tabs base={`${v.base}/compliance`} current={key} items={(Object.keys(F) as (keyof typeof F)[]).map((k) => ({ key: k, label: F[k].label, count: rows(k).length }))} />
      <DataTable key={key} name={`compliance-${key}`} sort={{ key: 'ref' }} columns={[{ key: 'ref', label: 'Reference', kind: 'mono', filter: true }, { key: 'title', label: 'Control', wide: true }, { key: 'id', label: 'ID', kind: 'mono', hideOnMobile: true }, { key: 'status', label: 'Result', kind: 'status', filter: true }, { key: 'summary', label: 'Evidence', wide: true, hideOnMobile: true }]} rows={rows(key)} />
    </>
  );
}
