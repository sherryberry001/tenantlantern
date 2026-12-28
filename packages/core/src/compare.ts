import { CONTROL_BY_ID } from './controls';
import type { ControlResult, ResultStatus } from './types';

export interface Change { controlId: string; before: ResultStatus | null; after: ResultStatus; kind: 'new' | 'resolved' | 'worse' | 'better' | 'visibility' }
const open = (s: ResultStatus | null) => s === 'FAIL' || s === 'WARNING';
const known = (s: ResultStatus | null) => s === 'PASS' || open(s);

/** A finding counts as resolved only when it moved to PASS. Losing visibility is never an improvement. */
export function compareResults(before: ControlResult[], after: ControlResult[]): Change[] {
  const prev = new Map(before.map((r) => [r.controlId, r.status]));
  const out: Change[] = [];
  for (const r of after) {
    if (!CONTROL_BY_ID.has(r.controlId)) continue;
    const b = prev.get(r.controlId) ?? null;
    if (b === r.status) continue;
    const kind: Change['kind'] | null =
      open(b) && r.status === 'PASS' ? 'resolved'
      : !open(b) && open(r.status) ? 'new'
      : b === 'WARNING' && r.status === 'FAIL' ? 'worse'
      : b === 'FAIL' && r.status === 'WARNING' ? 'better'
      : known(b) !== known(r.status) ? 'visibility' : null;
    if (kind) out.push({ controlId: r.controlId, before: b, after: r.status, kind });
  }
  return out;
}
