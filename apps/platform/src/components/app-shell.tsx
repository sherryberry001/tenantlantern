import { CONTROLS, PRODUCT } from '@guardian/core';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { isDemo } from '@/server/config';
import { activeJob, recentNotifications, unreadCount } from '@/server/repo';
import { atLeast } from '@/server/roles';
import type { TenantContext, Viewer } from '@/server/session';
import { ago } from './shared';
import { Shell } from './shell';

export async function AppShell({ viewer, tenant, children }: { viewer: Viewer; tenant?: TenantContext; children: ReactNode }) {
  const jar = await cookies();
  const x = tenant ? await tenant.run(async (tx) => ({ list: await recentNotifications(tx), unread: await unreadCount(tx), job: await activeJob(tx) })) : null;
  const personas = isDemo() ? (await import('@/server/demo')).DEMO.people.map(({ id, name, role }) => ({ id, name, role })) : [];
  return (
    <Shell demo={isDemo()} product={PRODUCT.name} theme={jar.get('theme')?.value === 'light' ? 'light' : 'dark'} collapsed={jar.get('sidebar')?.value === 'closed'} viewer={{ id: viewer.id, name: viewer.name, role: viewer.role, workspace: viewer.workspaceName, canRun: atLeast(viewer.role, 'analyst') }} personas={personas}
      tenants={viewer.tenants.map((t) => ({ id: t.id, name: t.name, domain: t.domain }))} tenantId={tenant?.tenant.id ?? null} unread={x?.unread ?? 0} activeJob={x?.job?.id ?? null} controls={CONTROLS.map((c) => ({ id: c.id, title: c.title }))}
      notifications={(x?.list ?? []).map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href, when: ago(n.createdAt), unread: !n.readAt }))}>{children}</Shell>
  );
}
