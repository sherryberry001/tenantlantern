import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireViewer } from '@/server/session';

export default async function WorkspaceLayout({ children }: { children: ReactNode }) { return <AppShell viewer={await requireViewer()}>{children}</AppShell>; }
