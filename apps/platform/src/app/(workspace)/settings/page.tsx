import { ENGINE_VERSION, PRODUCT } from '@lantern/core';
import { PageHeader, Panel } from '@lantern/ui';
import { cookies } from 'next/headers';
import { AppearanceForm, ResetDemo, WorkspaceForm } from '@/components/settings-forms';
import { DataTable } from '@/components/data-table';
import { inWorkspace } from '@/db/client';
import { aiProvider } from '@/server/ai';
import { config, isDemo } from '@/server/config';
import { getDb } from '@/server/db';
import { auditEntries } from '@/server/repo';
import { atLeast } from '@/server/roles';
import { requireViewer } from '@/server/session';

export const metadata = { title: 'Workspace settings' };
const PROVIDER = { none: 'No provider is configured. Answers come from local rules and nothing leaves the server.', 'azure-openai': 'Uses Azure OpenAI. Names, accounts and IDs are left out of what is sent.', 'openai-compatible': 'Uses an OpenAI-compatible endpoint. Names, accounts and IDs are left out of what is sent.' };
export default async function Settings() {
  const v = await requireViewer(), owner = atLeast(v.role, 'owner'), log = atLeast(v.role, 'admin') ? await inWorkspace(await getDb(), v.workspaceId, (tx) => auditEntries(tx, 500)) : null;
  return (
    <>
      <PageHeader title="Workspace settings" lead="Settings for one tenant are under Tenant settings." />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Profile"><dl className="space-y-2 text-sm">{[['Name', v.name], ['E-mail', v.email], ['Role', v.role]].map(([k, x]) => <div key={k} className="flex justify-between gap-3"><dt className="text-ink-2">{k}</dt><dd className="font-medium first-letter:uppercase">{x}</dd></div>)}</dl><p className="mt-3 border-t pt-3 text-sm text-ink-3">{isDemo() ? 'Demo profiles can be switched in the account menu.' : 'Your profile and role come from Entra ID.'}</p></Panel>
        <AppearanceForm theme={(await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark'} />
        <WorkspaceForm name={v.workspaceName} ai={v.aiEnabled} canEdit={owner} provider={PROVIDER[aiProvider()]} />
        <Panel title="Privacy"><ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2"><li>Lantern sends no telemetry.</li><li>Access tokens are kept in memory and never stored.</li><li>Passwords, mail and file content are never read.</li><li>Raw evidence is kept for the two latest assessments per tenant, and the list of changes for a year or your retention time.</li></ul><p className="mt-3 border-t pt-3 text-xs text-ink-3">{PRODUCT.name} {PRODUCT.version}, engine {ENGINE_VERSION}. {PRODUCT.disclaimer}</p></Panel>
        {isDemo() && owner && !config().DATABASE_URL && <ResetDemo />}
      </div>
      {log && <section className="mt-6"><h2 className="mb-2 text-sm font-semibold">Workspace events</h2><DataTable name="workspace-events" empty="No events" columns={[{ key: 'at', label: 'Time (UTC)', kind: 'date' }, { key: 'who', label: 'Who', filter: true }, { key: 'what', label: 'Event', kind: 'mono', filter: true }, { key: 'detail', label: 'Detail' }]} rows={log.map((r) => ({ id: String(r.id), cells: { at: r.createdAt.toISOString().slice(0, 19).replace('T', ' '), who: r.actor, what: r.action, detail: r.detail || null } }))} /></section>}
    </>
  );
}
