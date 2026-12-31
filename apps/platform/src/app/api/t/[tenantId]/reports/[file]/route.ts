import { reportDays, REPORT_KINDS, type ReportKind, reportToCsv, reportToDocx } from '@lantern/core';
import { renderPdf } from '@/server/pdf';
import { allow } from '@/server/rate-limit';
import { loadReport } from '@/server/report';
import { audit } from '@/server/repo';
import { requireTenant } from '@/server/session';

const TYPES = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8' };
export async function GET(req: Request, { params }: { params: Promise<{ tenantId: string; file: string }> }) {
  const p = await params, c = await requireTenant(p.tenantId), [kind, ext] = p.file.split('.') as [ReportKind, keyof typeof TYPES];
  if (!Object.hasOwn(REPORT_KINDS, kind) || !Object.hasOwn(TYPES, ext)) return new Response('Not found', { status: 404 });
  if (!allow(`report:${c.viewer.id}`, 30)) return new Response('Too many reports. Wait a minute.', { status: 429 });
  const days = reportDays(new URL(req.url).searchParams.get('days')), about = kind === 'changes' ? `${kind}-${days}-days` : kind;
  const r = await loadReport(c, kind, days);
  if (!r) return new Response('Run an assessment first.', { status: 409 });
  const body = ext === 'pdf' ? new Uint8Array(await renderPdf(r)) : ext === 'docx' ? new Uint8Array(reportToDocx(r)) : ext === 'csv' ? reportToCsv(r) : JSON.stringify(r, null, 2);
  await c.run((tx) => audit(tx, { workspaceId: c.viewer.workspaceId, tenantId: c.tenant.id, actor: c.viewer.name, action: 'report.exported', detail: `${about}.${ext}` }));
  const name = `${c.tenant.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${about}-${r.assessedAt.slice(0, 10)}.${ext}`;
  return new Response(body, { headers: { 'content-type': TYPES[ext], 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store' } });
}
