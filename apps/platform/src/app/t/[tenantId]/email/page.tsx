import { dnsText, mailReview } from '@lantern/core';
import { Empty, Notice, PageHeader, Panel } from '@lantern/ui';
import { Mail } from 'lucide-react';
import { CodeActions } from '@/components/code-actions';
import { DataTable } from '@/components/data-table';
import { DataGaps } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Email domains' };
export default async function Email({ params }: { params: Promise<{ tenantId: string }> }) {
  const v = await loadTenant(params), d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const r = mailReview(d);
  return (
    <>
      <PageHeader title="Email domains" lead="Whether someone else can send mail that looks like it comes from you, and which records to publish." />
      <DataGaps a={v.latest.assessment} keys={['mailDomains']} />
      {!r ? <Empty icon={Mail} title="DNS was not read">Run a new assessment. If it says the same again, check that the server can look up names in public DNS.</Empty> : !r.rows.length ? <Empty icon={Mail} title="No domains of your own">Addresses at onmicrosoft.com are not listed here.</Empty> : <div className="space-y-4">
        <p className="text-ink-2">{r.open ? `Fake mail is not fully stopped for ${r.open} of ${r.rows.length} ${r.rows.length === 1 ? 'domain' : 'domains'}.` : 'Fake mail is stopped for every domain.'}</p>
        <DataTable name="email-domains" columns={[{ key: 'domain', label: 'Domain' }, { key: 'note', label: 'What it means', wide: true }, { key: 'dmarc', label: 'DMARC', kind: 'pill', filter: true, tones: { Missing: 'high', 'Only watches': 'medium', Partly: 'medium', 'Stops fakes': 'good' } }, { key: 'spf', label: 'SPF', kind: 'pill', filter: true, tones: { Missing: 'high', Broken: 'high', Open: 'high', OK: 'good' } }, { key: 'dkim', label: 'DKIM', kind: 'pill', filter: true, tones: { Missing: 'high', Published: 'good' } }, { key: 'mail', label: 'Receives mail in', filter: true, hideOnMobile: true }]}
          rows={r.rows.map((x) => ({ id: x.domain, cells: { domain: x.domain, note: x.note, dmarc: x.dmarc, spf: x.spf, dkim: x.dkim, mail: x.mail } }))} />
        {r.steps.length > 0 && <Panel title="What to publish" note="A suggestion to check, for whoever runs your DNS. Lantern changes nothing." action={<CodeActions code={dnsText(r.steps)} filename="dns-records.txt" />}>
          <ul className="-my-3 divide-y">{r.steps.slice(0, 40).map((s) => <li key={s.name + s.type + s.value} className="grid gap-x-6 gap-y-1 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="min-w-0"><p className="font-medium break-words">{s.what} {s.type} <span className="break-all">{s.name}</span></p><p className="text-sm text-ink-2">{s.why}.</p></div>
            <code className="self-start rounded bg-muted-soft px-2 py-1.5 font-mono text-xs break-all">{s.value}</code>
          </li>)}</ul>
          {r.steps.length > 40 && <p className="mt-3 border-t pt-2 text-sm text-ink-3">And {r.steps.length - 40} more in the file.</p>}
        </Panel>}
        <Notice>SPF lists who may send, DKIM signs the mail, and DMARC tells receivers what to do when neither fits. A key in DNS does not prove that signing is turned on in Microsoft 365. DKIM keys for other services are not visible from outside. Microsoft also recommends a DMARC record for your onmicrosoft.com address, which Lantern does not check.</Notice>
      </div>}
    </>
  );
}
