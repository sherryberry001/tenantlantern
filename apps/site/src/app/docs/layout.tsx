import type { ReactNode } from 'react';
import { DocsNav } from '@/components/docs-nav';
import { Wrap } from '@/components/parts';
import { tree } from '@/lib/docs';

export default function DocsLayout({ children }: { children: ReactNode }) { return <Wrap className="grid grid-cols-1 gap-8 py-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12 lg:py-12"><div className="lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:p-0.5"><DocsNav tree={tree()} /></div>{children}</Wrap>; }
