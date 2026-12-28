'use client';
import { buttonClass, cn, Logo } from '@guardian/ui';
import { Menu, Moon, Sun, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

export function Header({ name, nav, demo, repository }: { name: string; nav: readonly (readonly [string, string])[]; demo: string; repository: string | null }) {
  const path = usePathname(), [open, setOpen] = useState(false);
  const flip = () => { const el = document.documentElement, dark = getComputedStyle(el).colorScheme === 'dark' || (!el.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches), t = dark ? 'light' : 'dark'; el.dataset.theme = t; try { localStorage.setItem('theme', t); } catch { /* storage is blocked */ } };
  const links = (cls: string) => nav.map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={path.startsWith(href) ? 'page' : undefined} className={cn(cls, path.startsWith(href) ? 'text-ink' : 'text-ink-2 hover:text-ink')}>{label}</Link>);
  return (
    <header className="sticky top-0 z-40 border-b bg-bg">
      <div className="mx-auto flex h-15 max-w-6xl items-center gap-6 px-5">
        <Link href="/" className="flex items-center gap-2.5 font-semibold"><Logo />{name}</Link>
        <nav aria-label="Main" className="hidden gap-5 text-sm font-medium md:flex">{links('py-2')}</nav>
        <div className="ml-auto flex items-center gap-2">
          {repository && <a href={repository} className={buttonClass('ghost', 'hidden sm:inline-flex')}>GitHub</a>}
          <button type="button" onClick={flip} aria-label="Switch between light and dark" className={buttonClass('ghost', 'px-2')}><Moon className="on-light" /><Sun className="on-dark" /></button>
          <Link href={demo} className={buttonClass('primary', 'hidden sm:inline-flex')}>Try the demo</Link>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu" className={buttonClass('ghost', 'px-2 md:hidden')}>{open ? <X /> : <Menu />}</button>
        </div>
      </div>
      {open && <nav aria-label="Mobile" className="grid border-t px-5 py-3 md:hidden">{links('py-2.5 font-medium')}<Link href={demo} onClick={() => setOpen(false)} className={buttonClass('primary', 'mt-2 h-10')}>Try the demo</Link></nav>}
    </header>
  );
}
