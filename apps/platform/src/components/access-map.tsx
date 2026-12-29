'use client';
import '@xyflow/react/dist/style.css';
import type { GraphEdge, GraphNode } from '@lantern/core/risk-graph';
import { Background, Controls, type Edge, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { type FlowNode, inColumns, Item, KIND } from './graph-nodes';

const nodeTypes = { item: Item };
/** Choosing an object asks the same question about that object. The table below holds the same links. */
export function AccessMap({ nodes, edges, start, links }: { nodes: GraphNode[]; edges: GraphEdge[]; start: string; links: Record<string, string> }) {
  const router = useRouter();
  const flow = useMemo(() => ({
    nodes: inColumns(nodes, edges).map(({ n, position }): FlowNode => ({ id: n.id, type: 'item', position, data: { n, dim: false, picked: n.id === start }, ariaLabel: `${KIND[n.type].label} ${n.label}`, className: links[n.id] ? '!cursor-pointer' : '!cursor-default' })),
    edges: edges.map((e): Edge => ({ id: e.id, source: e.from, target: e.to, label: edges.length <= 6 ? e.label : undefined, style: { stroke: e.from === start || e.to === start ? 'var(--accent)' : 'var(--line-strong)', strokeWidth: 1.5 }, labelStyle: { fill: 'var(--ink-2)', fontSize: 11 }, labelBgStyle: { fill: 'var(--sunken)' } })),
  }), [nodes, edges, start, links]);
  const rows = Math.max(...flow.nodes.map((n) => n.position.y)) / 66 + 1;
  const go = (id: string) => { const to = links[id]; if (to && id !== start) router.push(to); };
  return <div className="max-md:!h-[24rem]" style={{ height: Math.min(720, Math.max(280, rows * 58 + 48)) }} data-testid="access-map"><ReactFlowProvider><ReactFlow style={{ background: 'transparent' }} nodes={flow.nodes} edges={flow.edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: { top: '20px', right: '20px', bottom: '20px', left: '60px' }, maxZoom: 1.1 }} minZoom={0.1} maxZoom={2} nodesDraggable={false} nodesConnectable={false} onNodeClick={(_, n) => go(n.id)} onKeyDown={(e) => { const id = (e.target as HTMLElement).closest('.react-flow__node')?.getAttribute('data-id'); if (id && e.key === 'Enter') go(id); }}><Background bgColor="transparent" color="var(--line)" gap={22} /><Controls showInteractive={false} /></ReactFlow></ReactFlowProvider></div>;
}
