'use client';
import type { GraphNode, NodeType } from '@lantern/core/risk-graph';
import { cn } from '@lantern/ui';
import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import { AppWindow, Crown, FolderOpen, Globe, KeyRound, User, UserRoundPlus, Users } from 'lucide-react';

export const KIND: Record<NodeType, { label: string; icon: typeof User; col: number }> = {
  guest: { label: 'Guest', icon: UserRoundPlus, col: 0 }, user: { label: 'User', icon: User, col: 0 }, audience: { label: 'Audience', icon: Globe, col: 0 },
  group: { label: 'Group', icon: Users, col: 1 }, app: { label: 'Application', icon: AppWindow, col: 1 }, site: { label: 'Site', icon: FolderOpen, col: 2 }, role: { label: 'Role', icon: Crown, col: 2 }, permission: { label: 'Permission', icon: KeyRound, col: 2 },
};
export type FlowNode = Node<{ n: GraphNode; dim: boolean; picked: boolean }, 'item'>;
export function Item({ data: { n, dim, picked } }: NodeProps<FlowNode>) {
  const I = KIND[n.type].icon, hot = n.flags.length > 0;
  return <div className={cn('flex w-52 items-center gap-2 rounded-lg border bg-raised px-2.5 py-2 text-left text-sm transition-opacity', hot && 'border-high/60', picked && 'border-accent ring-2 ring-accent/40', dim && 'opacity-25')}>
    <Handle type="target" position={Position.Left} className="!size-1 !border-0 !bg-transparent" /><span className={cn('grid size-7 shrink-0 place-items-center rounded-md', hot ? 'bg-high-soft text-high' : 'bg-muted-soft text-ink-2')}><I className="size-4" /></span><span className="min-w-0"><span className="block truncate font-medium text-ink">{n.label}</span><span className="block text-xs text-ink-3">{KIND[n.type].label}{hot && `, ${n.flags.length} ${n.flags.length === 1 ? 'weakness' : 'weaknesses'}`}</span></span><Handle type="source" position={Position.Right} className="!size-1 !border-0 !bg-transparent" />
  </div>;
}
/** Places objects in columns, from people on the left to what they reach on the right. */
export function inColumns(inScope: GraphNode[], es: { from: string; to: string }[]) {
  /* A person who belongs to an audience stands to the left of it. */
  const cols: GraphNode[][] = [[], [], [], []], joined = new Set(es.map((e) => e.to)); for (const n of inScope) { const c = KIND[n.type].col; cols[c ? c + 1 : n.type === 'audience' && joined.has(n.id) ? 1 : 0]!.push(n); }
  /* Order each column by the average position of its neighbours, which keeps lines short. */
  const pos = new Map<string, number>(); cols.forEach((c) => c.forEach((n, i) => pos.set(n.id, i / Math.max(1, c.length))));
  for (let pass = 0; pass < 6; pass++) for (const c of cols) { const w = new Map(c.map((n) => { const near = es.filter((e) => e.from === n.id || e.to === n.id).map((e) => pos.get(e.from === n.id ? e.to : e.from)!); return [n.id, near.length ? near.reduce((a, b) => a + b, 0) / near.length : pos.get(n.id)!]; })); c.sort((a, b) => w.get(a.id)! - w.get(b.id)! || a.id.localeCompare(b.id)); c.forEach((n, i) => pos.set(n.id, i / Math.max(1, c.length))); }
  const used = cols.filter((c) => c.length), tall = Math.max(...used.map((c) => c.length), 1);
  const gap = used.length > 3 ? 280 : 330, at = new Map(used.flatMap((c) => c.map((n, i) => [n.id, (i + (tall - c.length) / 2) * 66] as const)));
  /* An audience between people and groups moves level with what it opens, clear of the lines that pass it. */
  for (const n of cols[1]!) { const ys = es.filter((e) => e.from === n.id).map((e) => at.get(e.to) ?? 0); if (ys.length) at.set(n.id, ys.reduce((x, y) => x + y, 0) / ys.length); }
  return used.flatMap((c, x) => c.map((n) => ({ n, position: { x: x * gap, y: at.get(n.id)! } })));
}
