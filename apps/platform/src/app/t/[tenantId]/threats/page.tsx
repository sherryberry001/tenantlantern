import { CONTROL_BY_ID, pretenders, prioritise } from '@lantern/core';
import { PageHeader, Panel } from '@lantern/ui';
import { DataTable } from '@/components/data-table';
import { PretendersView } from '@/components/pretenders-view';
import { DataGaps, day, FindingList, Tabs } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Threat signals' };
const CONFIG = ['PA-005', 'PA-006', 'PA-007', 'APP-003', 'APP-004', 'APP-005', 'APP-007', 'CA-005', 'CA-007'];
export default async function Threats({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string }> }) {
  const v = await loadTenant(params), pretending = (await searchParams).view === 'pretend', d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const found = pretenders(d, v.now, v.settings.inactiveUserDays);
  return (
    <>
      <PageHeader title="Threat signals" lead={pretending ? 'Guests and apps that could be taken for a colleague, a partner or Microsoft.' : 'What Microsoft has detected, kept apart from settings that only make an attack easier.'} />
      <Tabs base={`${v.base}/threats`} current={pretending ? 'pretend' : 'signals'} items={[{ key: 'signals', label: 'Signals' }, { key: 'pretend', label: 'Not what it seems', count: found?.rows.length ?? 0 }]} />
      {pretending ? <><DataGaps a={v.latest.assessment} keys={['users', 'servicePrincipals', 'applications', 'organisation', 'roleAssignments']} /><PretendersView pretenders={found} base={v.base} /></> : <>
      <h2 className="mb-1 text-base font-semibold">Detected by Microsoft</h2><p className="mb-3 text-sm text-ink-2">Signals about real activity, as they were at the latest assessment. This is not a live feed.</p>
      <DataGaps a={v.latest.assessment} keys={['alerts', 'riskyUsers']} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section><h3 className="mb-2 text-sm font-semibold">Security alerts</h3>{d.alerts.data ? <DataTable name="alerts" sort={{ key: 'at', desc: true }} columns={[{ key: 'title', label: 'Alert', wide: true }, { key: 'sev', label: 'Severity', kind: 'severity', filter: true }, { key: 'state', label: 'State', filter: true }, { key: 'at', label: 'Created', kind: 'date' }]} rows={d.alerts.data.map((a) => ({ id: a.id, sub: a.source, cells: { title: a.title, sev: a.severity, state: { new: 'New', inProgress: 'In progress', resolved: 'Resolved' }[a.status] ?? a.status, at: day(a.createdDateTime) } }))} /> : <Panel>Alerts were not collected.</Panel>}</section>
        <section><h3 className="mb-2 text-sm font-semibold">Risky users</h3>{d.riskyUsers.data ? <DataTable name="risky-users" columns={[{ key: 'who', label: 'Account', wide: true }, { key: 'level', label: 'Risk', kind: 'pill', filter: true, tones: { high: 'critical', medium: 'medium' } }, { key: 'state', label: 'State', filter: true }, { key: 'at', label: 'Updated', kind: 'date' }]} rows={d.riskyUsers.data.map((r) => ({ id: r.id, cells: { who: r.userPrincipalName, level: r.riskLevel, state: r.riskState === 'atRisk' ? 'At risk' : r.riskState, at: day(r.riskLastUpdated) } }))} /> : <Panel>Risky users were not collected.</Panel>}</section>
      </div>
      <h2 className="mt-7 mb-1 text-base font-semibold">Risky configuration</h2><p className="mb-3 text-sm text-ink-2">Weaknesses found by Lantern. They do not mean that anything has happened.</p>
      <Panel><FindingList results={prioritise(v.latest.results.filter((r) => CONFIG.includes(r.controlId) && CONTROL_BY_ID.has(r.controlId)))} base={v.base} /></Panel>
      </>}
    </>
  );
}
