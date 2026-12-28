import { CONTROL_BY_ID, prioritise } from '@guardian/core';
import { buttonClass, PageHeader, Stat, StatRow } from '@guardian/ui';
import { Download } from 'lucide-react';
import { DataTable } from '@/components/data-table';
import { day } from '@/components/shared';
import { users } from '@/db/schema';
import { workItems } from '@/server/repo';
import { WORK_LABEL } from '@/server/roles';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Remediation' };
export default async function Remediation({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params);
  if (!v.latest) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const { work, names } = await v.c.run(async (tx) => ({ work: await workItems(tx), names: new Map((await tx.select().from(users)).map((u) => [u.id, u.name])) }));
  const by = new Map(work.map((w) => [w.controlId, w])), open = prioritise(v.latest.results), rank = new Map(open.map((r, i) => [r.controlId, i + 1])), today = day(new Date())!;
  const ids = [...new Set([...open.map((r) => r.controlId), ...work.map((w) => w.controlId)])], res = new Map(v.latest.results.map((r) => [r.controlId, r]));
  const n = (s: string[]) => work.filter((w) => s.includes(w.status)).length, late = work.filter((w) => w.dueDate && w.dueDate < today && ['open', 'in_progress', 'awaiting_approval', 'approved'].includes(w.status)).length;
  return (
    <>
      <PageHeader title="Remediation" lead="Plan, approve and verify the work. Guardian advises and never changes your tenant."><a href={`/api${v.base}/reports/remediation.pdf`} className={buttonClass()}><Download />Progress report</a></PageHeader>
      <StatRow className="mb-4"><Stat label="Not started" value={ids.length - n(['in_progress', 'awaiting_approval', 'approved', 'resolved', 'risk_accepted', 'false_positive'])} /><Stat label="In progress" value={n(['in_progress', 'approved'])} /><Stat label="Awaiting approval" value={n(['awaiting_approval'])} /><Stat label="Overdue" value={late} /><Stat label="Resolved" value={n(['resolved'])} note="Verified by an assessment" /><Stat label="Risk accepted" value={n(['risk_accepted'])} /></StatRow>
      <DataTable name="remediation" sort={{ key: 'rank' }} columns={[{ key: 'title', label: 'Finding', wide: true }, { key: 'rank', label: 'Priority', kind: 'number' }, { key: 'sev', label: 'Severity', kind: 'severity', filter: true }, { key: 'status', label: 'Result', kind: 'status', filter: true, hideOnMobile: true }, { key: 'work', label: 'Work', kind: 'pill', filter: true, tones: { 'In progress': 'low', 'Awaiting approval': 'medium', Approved: 'accent', Resolved: 'good', 'Risk accepted': 'high' } }, { key: 'who', label: 'Owner', filter: true, hideOnMobile: true }, { key: 'due', label: 'Due', kind: 'date' }]}
        rows={ids.map((id) => { const c = CONTROL_BY_ID.get(id)!, w = by.get(id); return { id, href: `${v.base}/findings/${id}`, sub: c.remediation.summary, cells: { title: c.title, rank: rank.get(id) ?? 999, sev: c.severity, status: res.get(id)?.status ?? null, work: WORK_LABEL[w?.status ?? 'open'], who: w?.assigneeId ? names.get(w.assigneeId) ?? null : null, due: w?.dueDate ?? null } }; })} />
    </>
  );
}
