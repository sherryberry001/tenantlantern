'use client';
import { cn, fieldClass } from '@guardian/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

export function DocsNav({ tree }: { tree: { group: string; items: { slug: string; title: string; text: string }[] }[] }) {
  const path = usePathname(), [q, setQ] = useState(''), needle = q.trim().toLowerCase();
  const shown = tree.map((g) => ({ ...g, items: g.items.filter((i) => !needle || i.title.toLowerCase().includes(needle) || i.text.includes(needle)) })).filter((g) => g.items.length);
  const link = (i: { slug: string; title: string; text: string }) => { const at = needle.length > 1 ? i.text.indexOf(needle) : -1; return <li key={i.slug}><Link href={`/docs/${i.slug}`} aria-current={path === `/docs/${i.slug}` ? 'page' : undefined} className={cn('block rounded-md px-2.5 py-1.5 text-sm', path === `/docs/${i.slug}` ? 'bg-accent-soft font-medium text-ink' : 'text-ink-2 hover:bg-hover hover:text-ink')}>{i.title}{at >= 0 && <span className="block truncate text-xs text-ink-3">{i.text.slice(Math.max(0, at - 12), at + 50)}</span>}</Link></li>; };
  return (
    <nav aria-label="Documentation">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the documentation" placeholder="Search the docs" className={cn(fieldClass, 'mb-4 h-9')} />
      <details className="lg:hidden" open={!!needle}><summary className="py-1 text-sm font-medium">All pages</summary><ul>{shown.flatMap((g) => g.items).map(link)}</ul></details>
      <div className="hidden space-y-5 lg:block">{shown.map((g) => <div key={g.group}><p className="mb-1 px-2.5 text-xs text-ink-3">{g.group}</p><ul>{g.items.map(link)}</ul></div>)}</div>
      {!shown.length && <p className="text-sm text-ink-3">Nothing matches.</p>}
    </nav>
  );
}
