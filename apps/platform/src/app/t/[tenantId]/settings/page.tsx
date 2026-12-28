import { type PermissionTier, permissionMatrix, TIERS } from '@guardian/core';
import { Mono, PageHeader, Panel, Pill } from '@guardian/ui';
import { AccessForm, DataForm, LimitsForm, TiersForm } from '@/components/settings-forms';
import { tenantAccess, users } from '@/db/schema';
import { settingsOf } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { requireTenant } from '@/server/session';

export const metadata = { title: 'Tenant settings' };
export default async function Settings({ params }: { params: Promise<{ tenantId: string }> }) {
  const c = await requireTenant((await params).tenantId), t = c.tenant, demo = t.mode === 'demo', admin = atLeast(c.viewer.role, 'admin'), owner = atLeast(c.viewer.role, 'owner');
  const people = await c.run(async (tx) => { const has = new Set((await tx.select().from(tenantAccess)).filter((a) => a.tenantId === t.id).map((a) => a.userId)); return (await tx.select().from(users).orderBy(users.name)).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, access: has.has(u.id) })); });
  const tiers = demo ? Object.keys(TIERS) : t.settings.tiers ?? Object.keys(TIERS).filter((k) => TIERS[k as PermissionTier].defaultOn);
  return (
    <>
      <PageHeader title="Tenant settings" lead={<>{t.name}, {t.domain}. {demo ? 'A fictional demo tenant.' : `Entra tenant ${t.entraTenantId}.`}</>} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <LimitsForm tenantId={t.id} values={{ ...settingsOf(t.settings) }} canEdit={admin} />
        <TiersForm tenantId={t.id} tiers={tiers} options={Object.entries(TIERS).map(([key, x]) => ({ key, label: x.label, description: x.description }))} disabled={demo || !admin} note={demo ? 'Demo data is generated, so nothing is collected.' : 'Turning on a tier also needs the permission in Entra ID.'} />
        <AccessForm tenantId={t.id} people={people} self={c.viewer.id} canEdit={owner} />
        <DataForm tenantId={t.id} name={t.name} days={t.settings.retentionDays} canEdit={owner} demo={demo} />
      </div>
      <Panel className="mt-4" title="Permissions Guardian asks for" note="All are read-only application permissions in Microsoft Graph, and all need admin consent." bodyClass="p-0"><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Permissions"><table className="w-full text-left text-sm"><thead><tr className="border-b text-ink-2"><th className="px-4 py-2 font-medium">Permission</th><th className="px-3 py-2 font-medium">Tier</th><th className="px-3 py-2 font-medium">Used for</th></tr></thead><tbody>{permissionMatrix().map((p) => <tr key={p.permission} className="border-b align-top last:border-0"><td className="px-4 py-2"><Mono className="text-ink">{p.permission}</Mono></td><td className="px-3 py-2"><Pill tone={p.tier === 'core' ? 'low' : p.tier === 'risk' ? 'medium' : 'high'}>{TIERS[p.tier].label}</Pill></td><td className="px-3 py-2 text-ink-2">{p.datasets.join(', ')}</td></tr>)}</tbody></table></div></Panel>
    </>
  );
}
