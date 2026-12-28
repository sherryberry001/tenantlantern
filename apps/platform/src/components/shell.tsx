'use client';
import { buttonClass, cn, Logo, Pill } from '@guardian/ui';
import { Bell, Check, ChevronsUpDown, LogOut, Menu, Moon, PanelLeft, Play, Search, Sun, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { DropdownMenu, Popover } from 'radix-ui';
import { type ReactNode, useEffect, useState, useTransition } from 'react';
import { markNotificationsRead, setTheme, startAssessment, switchPersona } from '@/server/actions';
import { CommandPalette } from './command-palette';
import { GLOBAL_NAV, NAV } from './nav';
import { Toaster, toast } from './toast';

export interface ShellProps {
  demo: boolean; product: string; theme: 'light' | 'dark'; collapsed: boolean;
  viewer: { id: string; name: string; role: string; workspace: string; canRun: boolean };
  personas: { id: string; name: string; role: string }[];
  tenants: { id: string; name: string; domain: string }[];
  tenantId: string | null;
  notifications: { id: number; title: string; body: string; href: string; when: string; unread: boolean }[];
  unread: number;
  controls: { id: string; title: string }[];
  activeJob: string | null;
  children: ReactNode;
}
const menu = 'z-50 min-w-56 rounded-lg border bg-raised p-1 shadow-pop';
const item = 'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-highlighted:bg-hover';

export function Shell(p: ShellProps) {
  const path = usePathname(), router = useRouter();
  const [collapsed, setCollapsed] = useState(p.collapsed), [drawer, setDrawer] = useState(false), [palette, setPalette] = useState(false);
  const [, start] = useTransition();
  const base = p.tenantId ? `/t/${p.tenantId}` : null, tenant = p.tenants.find((t) => t.id === p.tenantId);
  const home = base ?? (p.tenants[0] ? `/t/${p.tenants[0].id}` : null);
  const toggleTheme = () => start(async () => { await setTheme(p.theme === 'dark' ? 'light' : 'dark'); router.refresh(); });
  const toggleSide = () => { setCollapsed((c) => { document.cookie = `sidebar=${c ? 'open' : 'closed'}; path=/; max-age=31536000; samesite=lax`; return !c; }); };
  const run = () => start(async () => { if (!p.tenantId) return; const r = await startAssessment(p.tenantId); if (r.error) toast(r.error, 'error'); router.refresh(); });

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((o) => !o); }
      else if (!typing && e.key === '/') { e.preventDefault(); setPalette(true); }
      else if (!typing && e.key === '[' ) toggleSide();
    };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  }, []);

  const link = (href: string, label: string, Icon: (typeof GLOBAL_NAV)[number]['icon'], active: boolean, mini: boolean) => (
    <Link key={href} href={href} onClick={() => setDrawer(false)} aria-current={active ? 'page' : undefined} title={mini ? label : undefined} className={cn('flex h-7.5 items-center gap-2.5 rounded-md px-2 text-sm transition-colors', active ? 'bg-accent-soft font-medium text-ink' : 'text-ink-2 hover:bg-hover hover:text-ink', mini && 'justify-center')}>
      <Icon className={cn('size-4 shrink-0', active && 'text-accent')} /><span className={cn(mini && 'sr-only')}>{label}</span>
    </Link>
  );
  const nav = (mini: boolean) => (
    <nav aria-label="Main" className="flex-1 space-y-3 overflow-y-auto px-2 py-2">
      {home && NAV.map((g) => <div key={g.group}><p className={cn('mb-1 px-2 text-xs text-ink-3', mini && 'sr-only')}>{g.group}</p><div className="space-y-px">{g.items.map((i) => link(home + i.path, i.label, i.icon, !!base && (i.path ? path.startsWith(base + i.path) : path === base), mini))}</div></div>)}
      <div><p className={cn('mb-1 px-2 text-xs text-ink-3', mini && 'sr-only')}>Workspace</p><div className="space-y-px">{GLOBAL_NAV.map((i) => link(i.href, i.label, i.icon, path.startsWith(i.href), mini))}</div></div>
    </nav>
  );
  const switcher = (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex h-8 min-w-0 items-center gap-2 rounded-md border bg-surface px-2.5 text-sm hover:bg-hover"><span className="sr-only">Switch tenant, current: </span><span className="truncate font-medium">{tenant?.name ?? 'Choose tenant'}</span><ChevronsUpDown className="size-3.5 shrink-0 text-ink-3" /></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content align="start" sideOffset={6} className={cn(menu, 'w-72')}>
        <DropdownMenu.Label className="px-2 py-1 text-xs text-ink-3">{p.viewer.workspace}</DropdownMenu.Label>
        {p.tenants.map((t) => <DropdownMenu.Item key={t.id} className={item} onSelect={() => { const rest = base && path.startsWith(base) ? path.slice(base.length).split('/').slice(0, 2).join('/') : ''; router.push(`/t/${t.id}${rest}`); }}><span className="min-w-0 flex-1"><span className="block truncate">{t.name}</span><span className="block truncate text-xs text-ink-3">{t.domain}</span></span>{t.id === p.tenantId && <Check className="size-4 text-accent" />}</DropdownMenu.Item>)}
        <DropdownMenu.Separator className="my-1 h-px bg-line" />
        <DropdownMenu.Item className={item} onSelect={() => router.push('/tenants')}>Compare all tenants</DropdownMenu.Item>
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>
  );

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded bg-raised px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <aside className={cn('no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sunken transition-[width] duration-200 lg:flex', collapsed ? 'w-14' : 'w-58')}>
        <Link href={home ?? '/tenants'} className="flex h-13 items-center gap-2.5 px-3.5 font-semibold"><Logo className="shrink-0" /><span className={cn('truncate', collapsed && 'sr-only')}>{p.product}</span></Link>
        {nav(collapsed)}
        <button type="button" onClick={toggleSide} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="m-2 flex h-8 items-center gap-2.5 rounded-md px-3 text-sm text-ink-3 hover:bg-hover hover:text-ink"><PanelLeft className="size-4 shrink-0" />{!collapsed && 'Collapse'}</button>
      </aside>
      {drawer && <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu" onKeyDown={(e) => e.key === 'Escape' && setDrawer(false)}>
        <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
        <div className="absolute inset-y-0 left-0 flex w-72 flex-col border-r bg-sunken"><div className="flex h-13 items-center justify-between px-3.5"><span className="flex items-center gap-2.5 font-semibold"><Logo />{p.product}</span><button type="button" autoFocus aria-label="Close menu" onClick={() => setDrawer(false)} className={buttonClass('ghost', 'px-2')}><X /></button></div>{nav(false)}</div>
      </div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-13 items-center gap-2 border-b bg-bg px-3 sm:px-5">
          <button type="button" aria-label="Open menu" onClick={() => setDrawer(true)} className={buttonClass('ghost', 'px-2 lg:hidden')}><Menu /></button>
          {switcher}
          {p.demo && <Pill tone="accent" className="hidden sm:inline-flex">Demo data</Pill>}
          <div className="flex-1" />
          <button type="button" onClick={() => setPalette(true)} aria-keyshortcuts="Meta+K Control+K" className="flex h-8 items-center gap-2 rounded-md border bg-surface px-2.5 text-sm text-ink-3 hover:bg-hover md:w-56"><Search className="size-4" /><span className="sr-only flex-1 text-left md:not-sr-only">Search</span><kbd aria-hidden="true" className="hidden font-mono text-xs md:block">⌘K</kbd></button>
          <Popover.Root onOpenChange={(o) => { if (!o && p.unread && p.tenantId) start(async () => { await markNotificationsRead(p.tenantId!); router.refresh(); }); }}>
            <Popover.Trigger className={buttonClass('ghost', 'relative px-2')} aria-label={p.unread ? `Notifications, ${p.unread} unread` : 'Notifications'}><Bell />{p.unread > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-accent ring-2 ring-bg" />}</Popover.Trigger>
            <Popover.Portal><Popover.Content align="end" sideOffset={6} className="z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border bg-raised shadow-pop" aria-label="Notifications"><p className="border-b px-3 py-2 text-sm font-semibold">Notifications</p>
              {p.notifications.length ? <ul className="max-h-96 divide-y overflow-y-auto">{p.notifications.map((n) => <li key={n.id}><Popover.Close asChild><Link href={n.href} className="flex gap-2 px-3 py-2.5 hover:bg-hover"><span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', n.unread ? 'bg-accent' : 'bg-transparent')} /><span className="min-w-0"><span className="block text-sm font-medium">{n.title}</span><span className="block text-xs text-ink-2">{n.body}</span><span className="block text-xs text-ink-3">{n.when}</span></span></Link></Popover.Close></li>)}</ul> : <p className="px-3 py-8 text-center text-sm text-ink-3">{p.tenantId ? 'Nothing to report yet.' : 'Open a tenant to see its notifications.'}</p>}
            </Popover.Content></Popover.Portal>
          </Popover.Root>
          <button type="button" onClick={toggleTheme} aria-label={p.theme === 'dark' ? 'Use light theme' : 'Use dark theme'} className={buttonClass('ghost', 'hidden px-2 sm:inline-flex')}>{p.theme === 'dark' ? <Sun /> : <Moon />}</button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent"><span className="sr-only">Account: {p.viewer.name}</span><span aria-hidden="true">{p.viewer.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span></DropdownMenu.Trigger>
            <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={6} className={menu}>
              <DropdownMenu.Label className="px-2 py-1.5"><span className="block text-sm font-medium">{p.viewer.name}</span><span className="block text-xs text-ink-3 capitalize">{p.viewer.role}</span></DropdownMenu.Label>
              <DropdownMenu.Separator className="my-1 h-px bg-line" />
              <DropdownMenu.Item className={cn(item, 'sm:hidden')} onSelect={toggleTheme}>{p.theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}{p.theme === 'dark' ? 'Light theme' : 'Dark theme'}</DropdownMenu.Item>
              <DropdownMenu.Item className={item} onSelect={() => router.push('/settings')}>Workspace settings</DropdownMenu.Item>
              {p.demo ? <><DropdownMenu.Label className="px-2 pt-2 pb-1 text-xs text-ink-3">View the demo as</DropdownMenu.Label>{p.personas.map((x) => <DropdownMenu.Item key={x.id} className={item} onSelect={() => start(async () => { await switchPersona(x.id); router.push('/'); router.refresh(); })}><span className="flex-1">{x.name}</span><span className="text-xs text-ink-3 capitalize">{x.role}</span>{x.id === p.viewer.id && <Check className="size-4 text-accent" />}</DropdownMenu.Item>)}</>
                : <DropdownMenu.Item asChild className={item} onSelect={(e) => e.preventDefault()}><form action="/api/auth/signout" method="post"><button type="submit" className="flex w-full items-center gap-2"><LogOut className="size-4" />Sign out</button></form></DropdownMenu.Item>}
            </DropdownMenu.Content></DropdownMenu.Portal>
          </DropdownMenu.Root>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-350 flex-1 px-3 py-5 outline-none sm:px-6 sm:py-6">{p.children}</main>
      </div>
      <CommandPalette open={palette} onOpenChange={setPalette} base={home} tenantId={p.tenantId} tenants={p.tenants} controls={p.controls}
        actions={[...(p.tenantId && p.viewer.canRun ? [{ label: 'Run assessment', icon: Play, run }] : []), { label: p.theme === 'dark' ? 'Use light theme' : 'Use dark theme', icon: p.theme === 'dark' ? Sun : Moon, run: toggleTheme }]} />
      <Toaster />
    </div>
  );
}
