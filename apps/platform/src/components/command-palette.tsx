'use client';
import { Mono } from '@guardian/ui';
import { Command } from 'cmdk';
import { Building2, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useEffect, useState } from 'react';
import { GLOBAL_NAV, NAV } from './nav';

interface Props { open: boolean; onOpenChange: (o: boolean) => void; base: string | null; tenantId: string | null; tenants: { id: string; name: string }[]; controls: { id: string; title: string }[]; actions: { label: string; icon: LucideIcon; run: () => void }[] }
interface Hit { type: string; name: string; detail: string; href: string }
const row = 'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm data-[selected=true]:bg-hover';
const group = '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3';

export function CommandPalette(p: Props) {
  const router = useRouter();
  const [q, setQ] = useState(''), [found, setFound] = useState<{ q: string; hits: Hit[] }>({ q: '', hits: [] });
  useEffect(() => {
    if (!p.tenantId || q.trim().length < 2) return;
    const c = new AbortController();
    const t = setTimeout(async () => { try { const r = await fetch(`/api/t/${p.tenantId}/search?q=${encodeURIComponent(q)}`, { signal: c.signal }); if (r.ok) setFound({ q, hits: (await r.json()) as Hit[] }); } catch { /* aborted */ } }, 180);
    return () => { clearTimeout(t); c.abort(); };
  }, [q, p.tenantId]);
  const hits = q.trim().length >= 2 && found.q === q ? found.hits : [];
  const close = (fn: () => void) => () => { p.onOpenChange(false); setQ(''); fn(); };
  const go = (href: string) => close(() => router.push(href));
  return (
    <Dialog.Root open={p.open} onOpenChange={p.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content aria-describedby={undefined} className="fixed top-[12vh] left-1/2 z-50 w-[min(38rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden rounded-xl border bg-raised shadow-pop">
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          <Command label="Search and commands" loop>
            <Command.Input value={q} onValueChange={setQ} placeholder="Search pages, controls, people, groups and apps" className="h-12 w-full border-b bg-transparent px-4 text-base outline-none placeholder:text-ink-3" />
            <Command.List className="max-h-[55vh] overflow-y-auto p-1.5">
              <Command.Empty className="px-4 py-10 text-center text-sm text-ink-3">Nothing matches.</Command.Empty>
              {hits.length > 0 && <Command.Group heading="In this tenant" className={group}>{hits.map((h) => <Command.Item key={h.type + h.href + h.name + h.detail} value={`${q} ${h.type} ${h.name} ${h.detail}`} onSelect={go(h.href)} className={row}><span className="min-w-0 flex-1 truncate">{h.name}<span className="ml-2 text-ink-3">{h.detail}</span></span><span className="text-xs text-ink-3">{h.type}</span></Command.Item>)}</Command.Group>}
              <Command.Group heading="Actions" className={group}>{p.actions.map((a) => <Command.Item key={a.label} onSelect={close(a.run)} className={row}><a.icon className="size-4 text-ink-3" />{a.label}</Command.Item>)}</Command.Group>
              <Command.Group heading="Pages" className={group}>
                {p.base && NAV.flatMap((g) => g.items).map((i) => <Command.Item key={i.label} onSelect={go(p.base + i.path)} className={row}><i.icon className="size-4 text-ink-3" />{i.label}</Command.Item>)}
                {GLOBAL_NAV.map((i) => <Command.Item key={i.label} onSelect={go(i.href)} className={row}><i.icon className="size-4 text-ink-3" />{i.label}</Command.Item>)}
              </Command.Group>
              <Command.Group heading="Tenants" className={group}>{p.tenants.map((t) => <Command.Item key={t.id} value={`tenant ${t.name}`} onSelect={go(`/t/${t.id}`)} className={row}><Building2 className="size-4 text-ink-3" />{t.name}</Command.Item>)}</Command.Group>
              <Command.Group heading="Controls" className={group}>{p.controls.map((c) => <Command.Item key={c.id} value={`${c.id} ${c.title}`} onSelect={go(p.tenantId ? `/t/${p.tenantId}/findings/${c.id}` : `/controls/${c.id}`)} className={row}><Mono>{c.id}</Mono><span className="truncate">{c.title}</span></Command.Item>)}</Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
