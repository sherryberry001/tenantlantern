import { CATEGORY_LABELS, CONTROL_BY_ID, DATASETS } from '@guardian/core';
import { Mono, Panel, Pill, Severity } from '@guardian/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export default async function ControlPage({ params }: { params: Promise<{ controlId: string }> }) {
  const c = CONTROL_BY_ID.get((await params).controlId);
  if (!c) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-ink-3"><Link href="/controls" className="hover:underline">Control library</Link><span className="mx-1.5">/</span>{c.id}</nav>
      <h1 className="text-xl font-semibold">{c.title}</h1><div className="mt-2 mb-5 flex flex-wrap gap-4"><Severity level={c.severity} /><span className="text-sm text-ink-2">{CATEGORY_LABELS[c.category]}</span><Mono>{c.id}</Mono></div>
      <div className="space-y-4">
        <Panel title="What it checks"><p>{c.description}</p><p className="mt-2 text-ink-2">{c.rationale}</p></Panel>
        <Panel title="Data and permissions"><ul className="space-y-3">{c.datasets.map((k) => <li key={k}><p className="font-medium">{DATASETS[k].label}</p><Mono>{DATASETS[k].endpoint}</Mono><p className="text-sm text-ink-2">{DATASETS[k].permissions.join(', ')}{DATASETS[k].licence && `. ${DATASETS[k].licence}`}</p>{DATASETS[k].note && <p className="text-sm text-ink-3">{DATASETS[k].note}</p>}</li>)}</ul>{c.licence && <p className="mt-3 border-t pt-3 text-sm">Also needs {c.licence}.</p>}</Panel>
        <Panel title="Remediation"><p className="font-medium">{c.remediation.summary}</p><ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-2">{c.remediation.steps.map((s) => <li key={s}>{s}</li>)}</ol></Panel>
        <Panel title="References"><ul className="mb-3 space-y-1">{c.references.map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">{r.title}</a></li>)}</ul><div className="flex flex-wrap gap-1">{c.frameworks.map((f) => <Pill key={f.framework + f.ref}>{f.framework} {f.ref}</Pill>)}</div></Panel>
      </div>
    </div>
  );
}
