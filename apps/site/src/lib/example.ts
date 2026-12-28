import { buildRiskGraph, CONTROL_BY_ID, DATASETS, DEFAULT_SETTINGS } from '@guardian/core';
import { generateDatasets, PROFILES } from '@guardian/demo';

/** A combined risk from the demo, calculated by the real engine when the site is built. */
export function example() {
  const now = new Date('2027-01-15T10:00:00Z'), tenant = PROFILES[0]!, chain = (fixes: string[], id?: string) => { const c = buildRiskGraph(generateDatasets(tenant, now, 6, fixes), now, DEFAULT_SETTINGS).chains; return id ? c.find((x) => x.id === id) : c.find((x) => x.title.includes('exposed administrator')); };
  const c = chain([])!, ids = c.breakWith.map((b) => b.controlId), sets = Array.from({ length: 2 ** ids.length }, (_, n) => ids.filter((_, i) => n & (1 << i)));
  return {
    tenant: tenant.name, title: c.title, why: c.why, evidence: c.evidence.map((e) => ({ label: e.label, value: typeof e.value === 'boolean' ? (e.value ? 'Yes' : 'No') : String(e.value), source: DATASETS[e.dataset].label })),
    fixes: c.breakWith.map((b) => ({ id: b.controlId, action: b.action, control: CONTROL_BY_ID.get(b.controlId)!.title })),
    outcomes: Object.fromEntries(sets.map((s) => { const x = chain(s, c.id); return [s.join('+'), x ? { total: x.priority.total, factors: x.priority.factors.map((f) => ({ points: f.points, reason: f.reason })) } : null]; })) as Record<string, { total: number; factors: { points: number; reason: string }[] } | null>,
  };
}
