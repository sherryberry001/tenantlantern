import { CONTROLS } from './controls';
import { DATASETS } from './datasets';
import type {
  AssessmentSettings, Control, ControlResult, DatasetKey, DatasetMap, Datasets, DatasetStatus, ResultStatus,
} from './types';
import { DEFAULT_SETTINGS } from './types';

/** What the engine reports when a dataset a control depends on is not complete. */
const BLOCKED: Partial<Record<DatasetStatus, { status: ResultStatus; text: string }>> = {
  error: { status: 'ERROR', text: 'could not be collected because the request failed' },
  forbidden: { status: 'UNKNOWN', text: 'could not be read because the permission is missing' },
  not_collected: { status: 'UNKNOWN', text: 'is not collected for this tenant' },
  unlicensed: { status: 'NOT_APPLICABLE', text: 'needs a licence this tenant does not have' },
};
const ORDER: DatasetStatus[] = ['error', 'forbidden', 'not_collected', 'unlicensed'];

/**
 * Evaluates one control. Data availability is decided here, never inside a control, so that no
 * control can report PASS on data that is missing or incomplete.
 */
export function evaluateControl(
  control: Control, datasets: Datasets, now: Date, settings: AssessmentSettings = DEFAULT_SETTINGS,
): ControlResult {
  const base = { controlId: control.id, assessedAt: now.toISOString() };
  const inputs = control.datasets.map((k) => (datasets[k] as Datasets[typeof k] | undefined) ??
    // The assessment is older than this kind of data.
    { key: k, status: 'not_collected' as const, data: null, collectedAt: now.toISOString(), detail: 'Run a new assessment' });

  for (const state of ORDER) {
    const hit = inputs.find((d) => d.status === state);
    const blocked = BLOCKED[state];
    if (hit && blocked) {
      return {
        ...base, status: blocked.status, affected: [],
        summary: `${DATASETS[hit.key].label} ${blocked.text}.`,
        evidence: [{ dataset: hit.key, label: 'Collection status', value: hit.detail ? `${state}: ${hit.detail}` : state }],
      };
    }
  }
  const empty = inputs.find((d) => d.data === null || d.data === undefined);
  if (empty) {
    return {
      ...base, status: 'ERROR', affected: [], summary: `${DATASETS[empty.key].label} returned no data.`,
      evidence: [{ dataset: empty.key, label: 'Collection status', value: 'no data' }],
    };
  }

  const data = Object.fromEntries(inputs.map((d) => [d.key, d.data])) as unknown as { [P in DatasetKey]: DatasetMap[P] };
  try {
    const out = control.evaluate({ now, data, settings });
    const partial = inputs.filter((d) => d.status === 'partial');
    const evidence = [
      ...out.evidence,
      ...partial.map((d) => ({ dataset: d.key, label: 'Collection status', value: `partial: ${d.detail ?? 'incomplete data'}` })),
    ];
    // A problem found in incomplete data is still a problem. The absence of one proves nothing.
    if (partial.length && (out.status === 'PASS' || out.status === 'NOT_APPLICABLE')) {
      return {
        ...base, status: 'UNKNOWN', affected: [], evidence,
        summary: `No issue found, but ${partial.map((d) => DATASETS[d.key].label).join(' and ')} is incomplete.`,
      };
    }
    return { ...base, status: out.status, summary: out.summary, evidence, affected: out.affected ?? [] };
  } catch (e) {
    return {
      ...base, status: 'ERROR', affected: [], evidence: [],
      summary: `The control failed to evaluate: ${e instanceof Error ? e.message : 'unknown error'}`,
    };
  }
}

export function runAssessment(
  datasets: Datasets, now: Date, settings: AssessmentSettings = DEFAULT_SETTINGS, controls: Control[] = CONTROLS,
): ControlResult[] {
  return controls.map((c) => evaluateControl(c, datasets, now, settings));
}
