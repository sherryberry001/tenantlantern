import { Notice, PageHeader } from '@guardian/ui';
import { Assistant } from '@/components/assistant';
import { aiProvider } from '@/server/ai';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Guardian AI' };
export default async function AssistantPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params), local = aiProvider() === 'none';
  if (!v.latest) return <NoAssessment c={v.c} jobId={v.jobId} />;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Guardian AI" lead="Ask about the latest assessment. Answers point to the controls they are based on." />
      {!v.c.viewer.aiEnabled ? <Notice tone="medium" title="Guardian AI is off">An owner can turn it on in workspace settings.</Notice> : <>
        <div className="mb-4"><Notice title={local ? 'Local rules, no language model' : 'An external AI provider is configured'}>{local ? 'No AI provider is set up. Answers are put together by fixed rules on this server, and nothing is sent anywhere.' : 'Control IDs, results and counts are sent to the provider. Names, accounts and IDs are left out. Do not type personal data in your question.'}</Notice></div>
        <Assistant tenantId={v.c.tenant.id} base={v.base} /></>}
    </div>
  );
}
