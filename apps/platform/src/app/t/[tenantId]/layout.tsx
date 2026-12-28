import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireTenant } from '@/server/session';

type P = { params: Promise<{ tenantId: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { return { title: (await requireTenant((await params).tenantId)).tenant.name }; }
export default async function TenantLayout({ children, params }: P & { children: ReactNode }) {
  const c = await requireTenant((await params).tenantId);
  return <AppShell viewer={c.viewer} tenant={c}>{children}</AppShell>;
}
