import { CATEGORY_LABELS, CONTROL_BY_ID } from '@guardian/core';
import { PageHeader } from '@guardian/ui';
import { DataTable } from '@/components/data-table';
import { RunButton } from '@/components/run-button';
import { when } from '@/components/shared';
import { workItems } from '@/server/repo';
import { WORK_LABEL } from '@/server/roles';
import { loadTenant, NoAssessment } from '@/server/view';

type Q = { status?: string; severity?: string; category?: string; q?: string };
export default async function Findings({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<Q> }) {
  const v = await loadTenant(params), q = await searchParams;
  if (!v.latest) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const work = new Map((await v.c.run((tx) => workItems(tx))).map((w) => [w.controlId, w.status]));
  return (
    <>
      <PageHeader title="Security scanner" lead={`Every control with its result and evidence. Assessed ${when(v.latest.assessment.assessedAt)}.`}><RunButton tenantId={v.c.tenant.id} jobId={v.jobId} canRun={v.canEdit} /></PageHeader>
      <DataTable key={JSON.stringify(q)} name="findings" initialQuery={q.q ?? ''} initialFilters={{ status: q.status ?? '', severity: q.severity ?? '', category: q.category ?? '' }} sort={{ key: 'status' }}
        columns={[{ key: 'title', label: 'Control', wide: true }, { key: 'id', label: 'ID', kind: 'mono', hideOnMobile: true }, { key: 'status', label: 'Result', kind: 'status', filter: true }, { key: 'severity', label: 'Severity', kind: 'severity', filter: true }, { key: 'category', label: 'Area', filter: true, hideOnMobile: true }, { key: 'summary', label: 'Finding', wide: true, hideOnMobile: true }, { key: 'affected', label: 'Affected', kind: 'number' }, { key: 'work', label: 'Work', filter: true, hideOnMobile: true }]}
        rows={v.latest.results.map((r) => { const c = CONTROL_BY_ID.get(r.controlId)!; return { id: r.controlId, href: `${v.base}/findings/${r.controlId}`, cells: { title: c.title, id: c.id, status: r.status, severity: c.severity, category: CATEGORY_LABELS[c.category], summary: r.summary, affected: r.affected.length, work: r.status === 'FAIL' || r.status === 'WARNING' ? WORK_LABEL[work.get(c.id) ?? 'open'] : work.has(c.id) ? WORK_LABEL[work.get(c.id)!] : null } }; })} />
    </>
  );
}
