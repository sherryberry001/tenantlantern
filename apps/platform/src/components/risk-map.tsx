'use client';
import '@xyflow/react/dist/style.css';
import type { GraphNode, NodeType, RiskGraph } from '@lantern/core/risk-graph';
import { Button, cn, fieldClass, Meter, Mono, Panel, Pill } from '@lantern/ui';
import { Background, Controls, type Edge, Handle, type Node, type NodeProps, Position, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { AppWindow, Crown, Globe, KeyRound, Search, User, UserRoundPlus, Users, FolderOpen } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

const KIND: Record<NodeType, { label: string; icon: typeof User; col: number }> = {
  guest: { label: 'Guest', icon: UserRoundPlus, col: 0 }, user: { label: 'User', icon: User, col: 0 }, audience: { label: 'Audience', icon: Globe, col: 0 },
  group: { label: 'Group', icon: Users, col: 1 }, app: { label: 'Application', icon: AppWindow, col: 1 }, site: { label: 'Site', icon: FolderOpen, col: 2 }, role: { label: 'Role', icon: Crown, col: 2 }, permission: { label: 'Permission', icon: KeyRound, col: 2 },
};
type FlowNode = Node<{ n: GraphNode; dim: boolean; picked: boolean }, 'item'>;
type DotNode = Node<FlowNode['data'], 'dot'>;
function Item({ data: { n, dim, picked } }: NodeProps<FlowNode>) {
  const I = KIND[n.type].icon, hot = n.flags.length > 0;
  return <div className={cn('flex w-52 items-center gap-2 rounded-lg border bg-raised px-2.5 py-2 text-left text-sm transition-opacity', hot && 'border-high/60', picked && 'border-accent ring-2 ring-accent/40', dim && 'opacity-25')}>
    <Handle type="target" position={Position.Left} className="!size-1 !border-0 !bg-transparent" /><span className={cn('grid size-7 shrink-0 place-items-center rounded-md', hot ? 'bg-high-soft text-high' : 'bg-muted-soft text-ink-2')}><I className="size-4" /></span><span className="min-w-0"><span className="block truncate font-medium text-ink">{n.label}</span><span className="block text-xs text-ink-3">{KIND[n.type].label}{hot && `, ${n.flags.length} ${n.flags.length === 1 ? 'weakness' : 'weaknesses'}`}</span></span><Handle type="source" position={Position.Right} className="!size-1 !border-0 !bg-transparent" />
  </div>;
}
/** Compact form for the overview. Objects with a weakness keep their name; others show it on hover and focus. */
function Dot({ data: { n, dim, picked } }: NodeProps<DotNode>) {
  const I = KIND[n.type].icon, hot = n.flags.length > 0;
  return <div title={`${KIND[n.type].label}: ${n.label}`} className={cn('group relative grid place-items-center rounded-full border transition-opacity', hot ? 'size-11 border-high bg-high-soft text-high' : 'size-8 border-line-strong bg-raised text-ink-2', picked && 'ring-4 ring-accent/40', dim && 'opacity-20')}>
    <Handle type="target" position={Position.Top} className="!top-1/2 !left-1/2 !size-0 !min-h-0 !min-w-0 !border-0 !opacity-0" /><I className={hot ? 'size-5' : 'size-4'} /><Handle type="source" position={Position.Top} className="!top-1/2 !left-1/2 !size-0 !min-h-0 !min-w-0 !border-0 !opacity-0" />
    <span className={cn('pointer-events-none absolute top-full mt-1 max-w-36 truncate rounded px-1 text-sm', hot || picked ? 'font-medium text-ink' : 'z-10 bg-raised text-ink-2 opacity-0 group-hover:opacity-100')}>{n.label}</span>
  </div>;
}
const nodeTypes = { item: Item, dot: Dot };
interface SimNode extends SimulationNodeDatum { id: string; r: number }
/** Same input, same picture: d3-force uses a fixed random sequence. */
function network(nodes: GraphNode[], edges: { from: string; to: string }[]) {
  const sim: SimNode[] = nodes.map((n) => ({ id: n.id, r: n.flags.length ? 58 : 27 }));
  forceSimulation(sim).force('link', forceLink<SimNode, { source: string; target: string }>(edges.map((e) => ({ source: e.from, target: e.to }))).id((n) => n.id).distance(95).strength(0.6)).force('charge', forceManyBody().strength(-260).distanceMax(420)).force('collide', forceCollide<SimNode>((n) => n.r)).force('x', forceX(0).strength(0.06)).force('y', forceY(0).strength(0.13)).stop().tick(300);
  return new Map(sim.map((n) => [n.id, { x: n.x!, y: n.y! }]));
}
interface Props { graph: RiskGraph; titles: Record<string, string>; sources: Record<string, string>; base: string; initial: string | null; leverage: { controlId: string; chains: number }[] }
export function RiskMap(p: Props) { return <ReactFlowProvider><Inner {...p} /></ReactFlowProvider>; }

function Inner({ graph, titles, sources, base, initial, leverage }: Props) {
  const flow = useReactFlow();
  const [risk, setRisk] = useState<string | null>(initial), [node, setNode] = useState<string | null>(null), [q, setQ] = useState(''), [types, setTypes] = useState<Set<NodeType>>(new Set());
  const chain = graph.chains.find((c) => c.id === risk) ?? null;
  const { nodes, edges } = useMemo((): { nodes: (FlowNode | DotNode)[]; edges: Edge[] } => {
    const inScope = graph.nodes.filter((n) => (chain ? chain.nodeIds.includes(n.id) : !types.has(n.type))), ids = new Set(inScope.map((n) => n.id));
    const es = graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to) && (!chain || chain.edgeIds.includes(e.id)));
    const s = q.trim().toLowerCase(), data = (n: GraphNode) => ({ n, dim: !!s && !n.label.toLowerCase().includes(s), picked: n.id === node }), ariaLabel = (n: GraphNode) => `${KIND[n.type].label} ${n.label}${n.flags.length ? `, ${n.flags.length} weaknesses` : ''}`;
    if (!chain) {
      const at = network(inScope, es), hot = new Set(inScope.filter((n) => n.flags.length).map((n) => n.id));
      return {
        nodes: inScope.map((n): DotNode => { const r = hot.has(n.id) ? 22 : 16, p = at.get(n.id)!; return { id: n.id, type: 'dot', position: { x: p.x - r, y: p.y - r }, data: data(n), ariaLabel: ariaLabel(n), zIndex: hot.has(n.id) ? 2 : 1 }; }),
        edges: es.map((e): Edge => { const near = node && (e.from === node || e.to === node), risky = hot.has(e.from) && hot.has(e.to); return { id: e.id, source: e.from, target: e.to, type: 'straight', style: { stroke: near ? 'var(--accent)' : risky ? 'var(--high)' : 'var(--line-strong)', strokeWidth: near || risky ? 2 : 1.25, opacity: node && !near ? 0.35 : 1 } }; }),
      };
    }
    const cols: GraphNode[][] = [[], [], []]; for (const n of inScope) cols[KIND[n.type].col]!.push(n);
    /* Order each column by the average position of its neighbours, which keeps lines short. */
    const pos = new Map<string, number>(); cols.forEach((c) => c.forEach((n, i) => pos.set(n.id, i / Math.max(1, c.length))));
    for (let pass = 0; pass < 6; pass++) for (const c of cols) { const w = new Map(c.map((n) => { const near = es.filter((e) => e.from === n.id || e.to === n.id).map((e) => pos.get(e.from === n.id ? e.to : e.from)!); return [n.id, near.length ? near.reduce((a, b) => a + b, 0) / near.length : pos.get(n.id)!]; })); c.sort((a, b) => w.get(a.id)! - w.get(b.id)! || a.id.localeCompare(b.id)); c.forEach((n, i) => pos.set(n.id, i / Math.max(1, c.length))); }
    const used = cols.filter((c) => c.length), tall = Math.max(...used.map((c) => c.length), 1);
    return {
      nodes: used.flatMap((c, x) => c.map((n, i): FlowNode => ({ id: n.id, type: 'item', position: { x: x * 330, y: (i + (tall - c.length) / 2) * 66 }, data: data(n), ariaLabel: ariaLabel(n) }))),
      edges: es.map((e): Edge => ({ id: e.id, source: e.from, target: e.to, label: es.length <= 12 ? e.label : undefined, style: { stroke: node && (e.from === node || e.to === node) ? 'var(--accent)' : 'var(--line-strong)', strokeWidth: 1.5 }, labelStyle: { fill: 'var(--ink-2)', fontSize: 11 }, labelBgStyle: { fill: 'var(--sunken)' } })),
    };
  }, [graph, chain, types, q, node]);
  useEffect(() => { const t = setTimeout(() => void flow.fitView({ padding: 0.14, maxZoom: 1.1, duration: 200 }), 40); return () => clearTimeout(t); }, [risk, types, flow]);
  const picked = graph.nodes.find((n) => n.id === node), links = picked ? graph.edges.filter((e) => e.from === picked.id || e.to === picked.id) : [], label = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[19rem_1fr]">
      <Panel title={`Combined risks (${graph.chains.length})`} bodyClass="max-h-80 overflow-y-auto p-1.5 xl:max-h-[39rem]">
        <button type="button" onClick={() => { setRisk(null); setNode(null); }} aria-pressed={!chain} className={cn('mb-1 w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-hover', !chain && 'bg-accent-soft font-medium')}>Whole attack surface<span className="block text-xs font-normal text-ink-3">{graph.nodes.length} objects, {graph.edges.length} relationships</span></button>
        {graph.chains.map((c) => <button key={c.id} type="button" aria-pressed={c.id === risk} onClick={() => { setRisk(c.id); setNode(null); setQ(''); }} className={cn('flex w-full gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-hover', c.id === risk && 'bg-accent-soft')}><span className="w-6 shrink-0 text-right font-semibold tabular-nums">{c.priority.total}</span><span className="min-w-0"><span className="block font-medium">{c.title}</span><span className="block text-xs text-ink-3">{c.controlIds.length} {c.controlIds.length === 1 ? 'weakness' : 'weaknesses'}{c.affectsCopilot && ', reaches Copilot'}</span></span></button>)}
        {!graph.chains.length && <p className="p-3 text-sm text-ink-2">No combinations were found in the collected data.</p>}
      </Panel>
      <div className="min-w-0 space-y-4">
        <div className="overflow-hidden rounded-lg border bg-sunken">
          <div className="flex flex-wrap items-center gap-2 border-b bg-surface p-2.5"><label className="relative w-full sm:w-56"><span className="sr-only">Find an object</span><Search className="absolute top-2 left-2.5 size-4 text-ink-3" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an object" className={cn(fieldClass, 'pl-8')} /></label>
            {!chain && (Object.keys(KIND) as NodeType[]).filter((t) => graph.nodes.some((n) => n.type === t)).map((t) => <Button key={t} variant={types.has(t) ? 'ghost' : 'secondary'} aria-pressed={!types.has(t)} className={cn('h-7 px-2 text-xs', types.has(t) && 'line-through opacity-60')} onClick={() => setTypes((s) => { const x = new Set(s); if (!x.delete(t)) x.add(t); return x; })}>{KIND[t].label}</Button>)}</div>
          <div className={chain ? 'h-[26rem]' : 'h-[26rem] md:h-[36rem]'} data-testid="risk-map"><ReactFlow style={{ background: 'transparent' }} nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.14, maxZoom: 1.1 }} minZoom={0.1} maxZoom={2} nodesDraggable={false} nodesConnectable={false} onNodeClick={(_, n) => setNode(n.id)} onPaneClick={() => setNode(null)} onSelectionChange={({ nodes: s }) => { if (s[0]) setNode(s[0].id); }}><Background bgColor="transparent" color="var(--line)" gap={22} /><Controls showInteractive={false} /></ReactFlow></div>
        </div>
        {picked && <Panel title={picked.label} note={`${KIND[picked.type].label}${picked.detail ? `. ${picked.detail}` : ''}`} action={<Button variant="ghost" onClick={() => setNode(null)}>Close</Button>}>
          {picked.flags.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{picked.flags.map((f) => <Link key={f} href={`${base}/findings/${f}`}><Pill tone="high">{titles[f]}</Pill></Link>)}</div>}
          <ul className="max-h-56 space-y-1.5 overflow-y-auto text-sm">{links.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-x-3"><span>{label(e.from)} <span className="text-ink-3">{e.label}</span> {label(e.to)}</span><span className="text-xs text-ink-3">Source: {sources[e.source.dataset]}</span></li>)}</ul>
        </Panel>}
        {chain ? <Panel title={chain.title} action={chain.affectsCopilot && <Pill tone="accent">Reaches Copilot</Pill>}>
          <p>{chain.why}</p>
          <div className="mt-4 grid gap-6 border-t pt-4 md:grid-cols-3">
            <div><h3 className="mb-2 text-sm font-semibold">Break the chain</h3><ul className="space-y-2 text-sm">{chain.breakWith.map((b) => <li key={b.controlId}><Link href={`${base}/findings/${b.controlId}`} className="hover:underline">{b.action}</Link> <Mono>{b.controlId}</Mono></li>)}</ul><p className="mt-2 text-xs text-ink-3">Any one of these removes part of the combination.</p></div>
            <div><h3 className="mb-2 text-sm font-semibold">Evidence</h3><ul className="space-y-1.5 text-sm">{chain.evidence.map((e, i) => <li key={i}><span className="text-ink-2">{e.label}:</span> {typeof e.value === 'boolean' ? (e.value ? 'Yes' : 'No') : e.value}<span className="block text-xs text-ink-3">{sources[e.dataset]}</span></li>)}</ul></div>
            <div><h3 className="mb-2 text-sm font-semibold">Priority {chain.priority.total}</h3><Meter value={chain.priority.total} label="Priority" className="mb-2" /><ul className="space-y-1.5 text-sm">{chain.priority.factors.map((f) => <li key={f.label} className="flex gap-2"><span className="w-7 shrink-0 text-right font-medium tabular-nums">{f.points > 0 ? `+${f.points}` : f.points}</span><span className="text-ink-2">{f.reason}</span></li>)}</ul></div>
          </div>
        </Panel> : leverage.length > 0 && <Panel title="Fixes with the widest effect"><ul className="space-y-2 text-sm">{leverage.map((l) => <li key={l.controlId} className="flex justify-between gap-3"><Link href={`${base}/findings/${l.controlId}`} className="font-medium hover:underline">{titles[l.controlId]}</Link><span className="shrink-0 text-ink-2">{l.chains} risks</span></li>)}</ul></Panel>}
      </div>
    </div>
  );
}
