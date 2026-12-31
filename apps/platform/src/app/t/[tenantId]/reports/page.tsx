import { REPORT_KINDS, type ReportKind } from '@lantern/core';
import { buttonClass, PageHeader, Panel } from '@lantern/ui';
import { Eye } from 'lucide-react';
import Link from 'next/link';
import { when } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Reports' };
export default async function Reports({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params);
  if (!v.latest) return <NoAssessment c={v.c} jobId={v.jobId} />;
  return (
    <>
      <PageHeader title="Reports" lead={<>Based on the assessment from {when(v.latest.assessment.assessedAt)}. Each report states its method and limitations.</>}><Link href="/tenants" className={buttonClass()}>Compare tenants</Link></PageHeader>
      <Panel bodyClass="p-0"><ul className="divide-y">{(Object.keys(REPORT_KINDS) as ReportKind[]).map((k) => <li key={k} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"><div className="min-w-60 flex-1"><p className="font-medium">{REPORT_KINDS[k].title}</p><p className="text-sm text-ink-2">{REPORT_KINDS[k].description}</p></div><div className="flex flex-wrap gap-2"><Link href={`${v.base}/reports/${k}`} className={buttonClass()}><Eye />View</Link>{[['pdf', 'PDF'], ['docx', 'Word'], ['csv', 'CSV'], ['json', 'JSON']].map(([x, label]) => <a key={x} href={`/api${v.base}/reports/${k}.${x}`} aria-label={`${REPORT_KINDS[k].title} as ${label}`} className={buttonClass(x === (k === 'handbook' || k === 'questions' ? 'docx' : 'pdf') ? 'secondary' : 'ghost', 'px-2.5')}>{label}</a>)}</div></li>)}</ul></Panel>
    </>
  );
}
