import { CONTROL_BY_ID, generateScript, SCRIPT_TEMPLATES } from '@guardian/core';
import { cn, Mono, Notice, PageHeader, Panel, Pill, StatusPill } from '@guardian/ui';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { codeToHtml } from 'shiki';
import { CodeActions } from '@/components/code-actions';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'PowerShell studio' };
export default async function Scripts({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ control?: string }> }) {
  const v = await loadTenant(params), { control } = await searchParams;
  if (!v.latest) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const res = new Map(v.latest.results.map((r) => [r.controlId, r])), id = SCRIPT_TEMPLATES.some((t) => t.controlId === control) ? control! : SCRIPT_TEMPLATES[0]!.controlId, s = generateScript(id, res.get(id)?.affected)!;
  // Shiki escapes the code and returns only its own markup.
  const html = await codeToHtml(s.code, { lang: 'powershell', themes: { light: 'github-light-high-contrast', dark: 'github-dark-default' }, defaultColor: 'light-dark()' });
  return (
    <>
      <PageHeader title="PowerShell studio" lead="Scripts for you to review and run yourself. Guardian never runs them." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[17rem_1fr]">
        <Panel title="Scripts" bodyClass="max-h-72 overflow-y-auto p-1.5 lg:max-h-none"><nav aria-label="Scripts">{SCRIPT_TEMPLATES.map((t) => <Link key={t.controlId} href={`${v.base}/scripts?control=${t.controlId}`} scroll={false} aria-current={t.controlId === id ? 'true' : undefined} className={cn('block rounded-md px-2.5 py-1.5 text-sm hover:bg-hover', t.controlId === id && 'bg-accent-soft font-medium')}>{t.title}<Mono className="ml-2 text-ink-3">{t.controlId}</Mono></Link>)}</nav></Panel>
        <div className="min-w-0 space-y-4">
          <Panel title={s.title} note={CONTROL_BY_ID.get(id)!.title} action={<div className="flex items-center gap-2"><Pill tone={s.kind === 'change' ? 'medium' : 'low'}>{s.kind === 'change' ? 'Changes settings' : 'Read-only'}</Pill>{res.has(id) && <StatusPill status={res.get(id)!.status} />}</div>}>
            <dl className="grid gap-4 text-sm sm:grid-cols-2"><div><dt className="text-ink-3">Impact</dt><dd>{s.impact}</dd></div><div><dt className="text-ink-3">Rollback</dt><dd>{s.rollback}</dd></div><div><dt className="text-ink-3">Modules</dt><dd className="flex flex-wrap gap-1">{s.modules.map((m) => <Mono key={m}>{m}</Mono>)}</dd></div><div><dt className="text-ink-3">Permissions</dt><dd className="flex flex-wrap gap-x-2">{s.permissions.map((m) => <Mono key={m}>{m}</Mono>)}</dd></div></dl>
            <ul className="mt-3 flex flex-wrap gap-4 border-t pt-3 text-sm">{s.docs.map((d) => <li key={d.url}><a href={d.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">{d.title}<ExternalLink className="size-3.5" /></a></li>)}</ul>
          </Panel>
          {s.kind === 'change' && <Notice tone="medium">Run the script with -WhatIf first. It then lists what it would do without changing anything.</Notice>}
          <Panel title={<Mono>{s.filename}</Mono>} bodyClass="p-0" action={<CodeActions code={s.code} filename={s.filename} />}><div tabIndex={0} role="region" aria-label="Script" className="overflow-x-auto p-4 text-xs leading-relaxed [&_pre]:!bg-transparent [&_code]:font-mono" dangerouslySetInnerHTML={{ __html: html }} /></Panel>
        </div>
      </div>
    </>
  );
}
