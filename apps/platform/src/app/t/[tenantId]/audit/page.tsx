import { Notice, PageHeader } from '@guardian/ui';
import { DataTable } from '@/components/data-table';
import { auditEntries } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { requireTenant } from '@/server/session';

export const metadata = { title: 'Audit log' };
export default async function Audit({ params }: { params: Promise<{ tenantId: string }> }) {
  const c = await requireTenant((await params).tenantId);
  if (!atLeast(c.viewer.role, 'analyst')) return <><PageHeader title="Audit log" /><Notice tone="medium">The audit log needs the analyst role.</Notice></>;
  const rows = await c.run((tx) => auditEntries(tx, 2000));
  return <><PageHeader title="Audit log" lead="Who did what in Guardian for this tenant. Entries cannot be edited, and tokens and secrets are never recorded." /><DataTable name="audit" columns={[{ key: 'at', label: 'Time (UTC)', kind: 'date' }, { key: 'who', label: 'Who', filter: true }, { key: 'what', label: 'Event', kind: 'mono', filter: true }, { key: 'detail', label: 'Detail', wide: true }]} rows={rows.map((r) => ({ id: String(r.id), cells: { at: r.createdAt.toISOString().slice(0, 19).replace('T', ' '), who: r.actor, what: r.action, detail: r.detail || null } }))} /></>;
}
