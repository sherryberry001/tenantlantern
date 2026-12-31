import { PRODUCT, REPORT_DAYS, reportDays, REPORT_KINDS, type ReportKind } from '@lantern/core';
import { buttonClass, Notice, Severity, StatusPill } from '@lantern/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Trend } from '@/components/charts';
import { PrintButton } from '@/components/print-button';
import { when } from '@/components/shared';
import { loadReport } from '@/server/report';
import { requireTenant } from '@/server/session';

const STATES = new Set(['PASS', 'FAIL', 'WARNING', 'UNKNOWN', 'ERROR', 'NOT_APPLICABLE']), SEV = new Set(['critical', 'high', 'medium', 'low']);
export default async function Report({ params, searchParams }: { params: Promise<{ tenantId: string; kind: string }>; searchParams: Promise<{ days?: string }> }) {
  const p = await params, days = reportDays((await searchParams).days), period = p.kind === 'changes' ? `?days=${days}` : '', c = await requireTenant(p.tenantId);
  if (!Object.hasOwn(REPORT_KINDS, p.kind)) notFound();
  const r = await loadReport(c, p.kind as ReportKind, days);
  if (!r) notFound(); const word = p.kind === 'handbook' || p.kind === 'questions';
  return (
    <article className="mx-auto max-w-5xl">
      <div className="no-print mb-5 flex flex-wrap justify-between gap-2"><Link href={`/t/${c.tenant.id}/reports`} className={buttonClass('ghost')}>All reports</Link><div className="flex flex-wrap gap-2"><PrintButton /><a href={`/api/t/${c.tenant.id}/reports/${p.kind}.docx${period}`} className={buttonClass(word ? 'primary' : 'secondary')}>Download Word</a><a href={`/api/t/${c.tenant.id}/reports/${p.kind}.pdf${period}`} className={buttonClass(word ? 'secondary' : 'primary')}>Download PDF</a></div></div>
      {period && <nav aria-label="Period" className="no-print mb-5 flex flex-wrap gap-1">{REPORT_DAYS.map((x) => <Link key={x} href={`/t/${c.tenant.id}/reports/changes?days=${x}`} aria-current={x === days ? 'true' : undefined} className={buttonClass(x === days ? 'secondary' : 'ghost')}>{x === 365 ? 'Last year' : `Last ${x} days`}</Link>)}</nav>}
      <p className="text-sm font-semibold text-accent">{PRODUCT.name}</p><h1 className="mt-1 text-3xl font-semibold">{r.title}</h1><p className="mt-1 mb-4 text-ink-2">{r.tenant}. Assessed {when(r.assessedAt)}.</p>
      {r.demo && <Notice tone="accent">Demo data. The organisation, people and findings are fictional.</Notice>}
      {r.summary.length > 0 && <section aria-labelledby="short" className="my-4 flex flex-col gap-5 rounded-lg border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"><div className="max-w-2xl"><h2 id="short" className="mb-2 text-base font-semibold">In short</h2>{r.summary.map((x) => <p key={x} className="mt-1.5 text-ink-2">{x}</p>)}</div>{r.headline && <p className="shrink-0 sm:text-center"><span className="block text-sm text-ink-2">{r.headline.label}</span><span className="text-5xl font-semibold">{r.headline.value ?? 'n/a'}</span>{r.headline.value !== null && <span className="ml-1 text-sm text-ink-3">of 100</span>}</p>}</section>}
      {r.blocks.map((b, i) => b.type === 'heading' ? <h2 key={i} className="mt-8 mb-2 text-base font-semibold">{b.text}</h2> : b.type === 'text' ? <p key={i} className="my-3 text-ink-2">{b.text}</p>
        : b.type === 'facts' ? <dl key={i} className="my-4 grid gap-px overflow-hidden rounded-lg border bg-line [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">{b.items.map(([k, v]) => <div key={k} className="bg-surface p-3"><dt className="text-sm text-ink-2 first-letter:uppercase">{k}</dt><dd className="text-lg font-semibold">{v}</dd></div>)}</dl>
        : b.type === 'trend' ? <div key={i} className="rounded-lg border bg-surface p-4"><Trend points={b.points} /></div>
        : b.type === 'bars' ? <dl key={i} className="space-y-2.5 rounded-lg border bg-surface p-4">{b.items.map((x) => <div key={x.label} className="grid grid-cols-[9rem_minmax(0,1fr)_6rem] items-center gap-3 text-sm"><dt>{x.label}</dt><dd className="h-2 rounded-full bg-muted-soft" aria-hidden="true"><div className="h-2 rounded-full bg-accent-fill" style={{ width: `${x.value ?? 0}%` }} /></dd><dd className="text-right font-medium">{x.value ?? 'Not assessed'}</dd></div>)}</dl>
        : <div key={i} className="overflow-x-auto rounded-lg border bg-surface" tabIndex={0} role="region" aria-label={`Table ${i + 1}`}><table className="w-full text-left text-sm"><thead><tr className="border-b text-ink-2">{b.columns.map((x) => <th key={x} className="px-3 py-2 font-medium">{x}</th>)}</tr></thead><tbody>{b.rows.slice(0, 1000).map((row, j) => <tr key={j} className="break-inside-avoid border-b align-top last:border-0">{row.map((x, k) => <td key={k} className={/^\d{4}-\d\d-\d\d$/.test(x) ? 'px-3 py-2 whitespace-nowrap' : 'px-3 py-2'}>{STATES.has(x) ? <StatusPill status={x} /> : SEV.has(x) && b.columns[k] === 'Severity' ? <Severity level={x} /> : x}</td>)}</tr>)}</tbody></table>{!b.rows.length && <p className="p-3 text-sm text-ink-3">Nothing to list.</p>}{b.rows.length > 1000 && <p className="border-t p-3 text-sm text-ink-3">Showing 1,000 of {b.rows.length} rows. The CSV has all of them.</p>}</div>)}
      <h2 className="mt-8 mb-2 text-base font-semibold">Methodology</h2><ul className="list-disc space-y-1 pl-5 text-ink-2">{r.methodology.map((x) => <li key={x}>{x}</li>)}</ul>
      <h2 className="mt-6 mb-2 text-base font-semibold">Limitations</h2><ul className="list-disc space-y-1 pl-5 text-ink-2">{r.limitations.map((x) => <li key={x}>{x}</li>)}</ul>
    </article>
  );
}
