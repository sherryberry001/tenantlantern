import { CONTROL_BY_ID } from './controls';
import type { Category, ControlResult, CopilotPillar, ResultStatus, Severity } from './types';

export const SEVERITY_WEIGHT: Record<Severity, number> = { critical: 10, high: 6, medium: 3, low: 1 };
export const STATUS_CREDIT: Partial<Record<ResultStatus, number>> = { PASS: 1, WARNING: 0.5, FAIL: 0 };

export interface ScoreLine { controlId: string; status: ResultStatus; weight: number; credit: number }
export interface Score {
  /** 0 to 100, or null when nothing could be assessed. */
  value: number | null;
  /** Share of applicable control weight that could be assessed, 0 to 100. */
  coverage: number;
  earned: number;
  possible: number;
  unassessed: number;
  lines: ScoreLine[];
}

/**
 * score    = sum(weight * credit) / sum(weight) over PASS, WARNING and FAIL
 * coverage = assessed weight / (assessed weight + UNKNOWN and ERROR weight)
 * NOT_APPLICABLE is left out of both.
 */
export function score(results: ControlResult[]): Score {
  let earned = 0, possible = 0, unassessed = 0;
  const lines: ScoreLine[] = [];
  for (const r of results) {
    const c = CONTROL_BY_ID.get(r.controlId);
    if (!c) continue;
    const weight = SEVERITY_WEIGHT[c.severity];
    const credit = STATUS_CREDIT[r.status];
    if (credit !== undefined) {
      earned += weight * credit;
      possible += weight;
      lines.push({ controlId: r.controlId, status: r.status, weight, credit });
    } else if (r.status !== 'NOT_APPLICABLE') {
      unassessed += weight;
      lines.push({ controlId: r.controlId, status: r.status, weight, credit: 0 });
    }
  }
  const total = possible + unassessed;
  return {
    value: possible ? Math.round((earned / possible) * 100) : null,
    coverage: total ? Math.round((possible / total) * 100) : 0,
    earned, possible, unassessed, lines,
  };
}

export const COPILOT_PILLARS: Record<CopilotPillar, { label: string; weight: number; why: string }> = {
  oversharing: { label: 'Oversharing', weight: 30, why: 'Copilot can surface anything a user already has access to.' },
  identity: { label: 'Identity security', weight: 20, why: 'A compromised account can query Copilot as that user.' },
  external: { label: 'External collaboration', weight: 15, why: 'Guests and external links widen who can reach content.' },
  protection: { label: 'Information protection', weight: 15, why: 'Labels tell people and Copilot what is sensitive.' },
  governance: { label: 'Governance', weight: 15, why: 'Ownerless and stale content produces outdated or unowned answers.' },
  licensing: { label: 'Licensing', weight: 5, why: 'Copilot licences should be assigned to people who will use them.' },
};

export interface PillarScore { pillar: CopilotPillar; label: string; weight: number; why: string; score: Score }
export interface CopilotScore { value: number | null; coverage: number; pillars: PillarScore[] }

/** Weighted mean of pillar scores. Pillars that could not be assessed lower coverage, not the score. */
export function copilotScore(results: ControlResult[]): CopilotScore {
  const pillars = (Object.keys(COPILOT_PILLARS) as CopilotPillar[]).map((pillar) => ({
    pillar, ...COPILOT_PILLARS[pillar],
    score: score(results.filter((r) => CONTROL_BY_ID.get(r.controlId)?.copilot === pillar)),
  }));
  const usable = pillars.filter((p) => p.score.value !== null);
  const w = usable.reduce((s, p) => s + p.weight, 0);
  return {
    value: w ? Math.round(usable.reduce((s, p) => s + p.weight * p.score.value!, 0) / w) : null,
    coverage: Math.round(pillars.reduce((s, p) => s + p.weight * p.score.coverage, 0) / 100),
    pillars,
  };
}

export interface AssessmentScores {
  overall: number | null;
  coverage: number;
  copilot: number | null;
  copilotCoverage: number;
  categories: Partial<Record<Category, number | null>>;
  counts: Record<ResultStatus, number>;
  severity: Record<Severity, number>;
}

export function summarise(results: ControlResult[]): AssessmentScores {
  const all = score(results);
  const cop = copilotScore(results);
  const counts: Record<ResultStatus, number> = { PASS: 0, FAIL: 0, WARNING: 0, NOT_APPLICABLE: 0, UNKNOWN: 0, ERROR: 0 };
  const severity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const byCategory = new Map<Category, ControlResult[]>();
  for (const r of results) {
    const c = CONTROL_BY_ID.get(r.controlId);
    if (!c) continue;
    counts[r.status]++;
    if (r.status === 'FAIL' || r.status === 'WARNING') severity[c.severity]++;
    byCategory.set(c.category, [...(byCategory.get(c.category) ?? []), r]);
  }
  return {
    overall: all.value, coverage: all.coverage, copilot: cop.value, copilotCoverage: cop.coverage,
    categories: Object.fromEntries([...byCategory].map(([k, v]) => [k, score(v).value])),
    counts, severity,
  };
}

/** Failed and warning controls ordered by severity, then by number of affected objects. */
export function prioritise(results: ControlResult[]): ControlResult[] {
  const rank = (r: ControlResult) =>
    SEVERITY_WEIGHT[CONTROL_BY_ID.get(r.controlId)?.severity ?? 'low'] * (r.status === 'FAIL' ? 1 : 0.5);
  return results
    .filter((r) => r.status === 'FAIL' || r.status === 'WARNING')
    .sort((a, b) => rank(b) - rank(a) || b.affected.length - a.affected.length || a.controlId.localeCompare(b.controlId));
}
