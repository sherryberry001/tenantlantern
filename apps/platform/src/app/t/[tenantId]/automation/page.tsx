import { PageHeader, Panel, Pill, type Tone } from '@lantern/ui';
import { AutomationForm, RetryButton } from '@/components/settings-forms';
import { RunButton } from '@/components/run-button';
import { when } from '@/components/shared';
import { jobHistory, schedule } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { loadTenant } from '@/server/view';

export const metadata = { title: 'Automation' };
const TONE: Record<string, Tone> = { queued: 'muted', running: 'low', succeeded: 'good', failed: 'critical' };
export default async function Automation({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params), x = await v.c.run(async (tx) => ({ jobs: await jobHistory(tx), plan: await schedule(tx) })), admin = atLeast(v.c.viewer.role, 'admin'), n = v.c.tenant.settings.notify ?? {};
  return (
    <>
      <PageHeader title="Automation" lead="Scheduled assessments and what you want to hear about."><RunButton tenantId={v.c.tenant.id} jobId={v.jobId} canRun={v.canEdit} /></PageHeader>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[24rem_1fr]">
        <AutomationForm tenantId={v.c.tenant.id} canEdit={admin} cadence={x.plan?.cadence ?? 'weekly'} enabled={x.plan?.enabled ?? false} next={x.plan?.enabled ? when(x.plan.nextRunAt) : null} notify={{ newFindings: n.newFindings !== false, accessChanges: n.accessChanges !== false, expiringCredentials: n.expiringCredentials !== false, failedJobs: n.failedJobs !== false }} />
        <Panel title="Job history" note="Failed runs are retried up to three times, with a longer wait each time." bodyClass="p-0">{x.jobs.length ? <ul className="divide-y">{x.jobs.map((j) => <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm"><Pill tone={TONE[j.status]} className="capitalize">{j.status}</Pill><span className="font-medium capitalize">{j.trigger}</span><span className="text-ink-2">{when(j.createdAt)}</span>{j.finishedAt && <span className="text-ink-3">{Math.max(1, Math.round((j.finishedAt.getTime() - j.createdAt.getTime()) / 1000))} s</span>}{j.attempts > 1 && <span className="text-ink-3">{j.attempts} attempts</span>}{j.status === 'failed' && v.canEdit && <span className="ml-auto"><RetryButton tenantId={v.c.tenant.id} jobId={j.id} /></span>}{j.error && <span className="w-full text-critical">{j.error}</span>}</li>)}</ul> : <p className="px-4 py-10 text-center text-sm text-ink-3">No jobs have run yet. Results from before this list existed are under Assessment history.</p>}</Panel>
      </div>
    </>
  );
}
