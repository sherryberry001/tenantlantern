import { generateDatasets, HISTORY_STEPS, PROFILES } from '@guardian/demo';
import { describe, expect, it } from 'vitest';
import { buildRiskGraph, compareResults, CONTROL_BY_ID, CONTROLS, copilotScore, DATASET_KEYS, DATASETS, evaluateControl, fixLeverage, runAssessment, score, type Datasets, type DatasetStatus } from '../src/index';

const now = new Date('2026-12-28T09:00:00Z');
const weak = PROFILES[2]!, first = PROFILES[0]!;
const clean = (p = first) => generateDatasets(p, now, HISTORY_STEPS, p.problems);
const withStatus = (d: Datasets, keys: string[], status: DatasetStatus): Datasets =>
  Object.fromEntries(Object.entries(d).map(([k, v]) => [k, keys.includes(k) ? { ...v, status, detail: 'test' } : v])) as unknown as Datasets;

describe('control library', () => {
  it('has unique, complete controls', () => {
    expect(new Set(CONTROLS.map((c) => c.id)).size).toBe(CONTROLS.length);
    for (const c of CONTROLS) {
      expect(c.id).toMatch(/^[A-Z]{2,3}-\d{3}$/);
      expect(c.datasets.length).toBeGreaterThan(0);
      expect(c.remediation.steps.length).toBeGreaterThan(0);
      expect(c.references.every((r) => r.url.startsWith('https://learn.microsoft.com/'))).toBe(true);
      expect(c.frameworks.length).toBeGreaterThan(0);
    }
  });
  it('requests read permissions only', () => {
    for (const d of Object.values(DATASETS)) for (const p of d.permissions) expect(p).not.toMatch(/\.(Read)?Write|FullControl|\.Send|\.Manage|AccessAsUser/);
  });
});

describe('every control', () => {
  const good = clean(), seen = PROFILES.flatMap((p) => Array.from({ length: HISTORY_STEPS }, (_, i) => runAssessment(generateDatasets(p, now, i + 1), now))).flat();
  for (const c of CONTROLS) {
    describe(c.id, () => {
      it('passes on a clean tenant and finds the problem elsewhere', () => {
        expect(evaluateControl(c, good, now).status).toBe('PASS');
        expect(seen.some((r) => r.controlId === c.id && (r.status === 'FAIL' || r.status === 'WARNING'))).toBe(true);
      });
      it.each([['forbidden', 'UNKNOWN'], ['not_collected', 'UNKNOWN'], ['unlicensed', 'NOT_APPLICABLE'], ['error', 'ERROR'], ['partial', 'UNKNOWN']] as const)('%s data gives %s, even when the data looks clean', (st, want) => {
        for (const k of c.datasets) expect(evaluateControl(c, withStatus(good, [k], st), now).status).toBe(want);
      });
      it('does not throw on empty lists', () => {
        const empty = Object.fromEntries(DATASET_KEYS.map((k) => [k, { ...good[k], data: Array.isArray(good[k].data) ? [] : good[k].data }])) as unknown as Datasets;
        expect(evaluateControl(c, empty, now).status).not.toBe('ERROR');
      });
    });
  }
  it('null data marked ok is an error', () => {
    const d = { ...good, users: { ...good.users, data: null } } as Datasets;
    expect(evaluateControl(CONTROL_BY_ID.get('ID-002')!, d, now).status).toBe('ERROR');
  });
  it('keeps a finding from partial data', () => {
    const d = withStatus(generateDatasets(weak, now), ['siteSharing'], 'partial');
    expect(evaluateControl(CONTROL_BY_ID.get('SP-009')!, d, now).status).toBe('FAIL');
  });
  it('does not call users inactive when activity is unreadable', () => {
    const d = structuredClone(generateDatasets(weak, now)); d.users.status = 'partial'; d.users.data!.forEach((u) => { u.lastSignIn = undefined; });
    expect(evaluateControl(CONTROL_BY_ID.get('ID-002')!, d, now).status).toBe('UNKNOWN');
  });
});

describe('Conditional Access edge cases', () => {
  const base = clean(), id = 'CA-001';
  const test = (patch: object) => { const d = structuredClone(base); Object.assign(d.caPolicies.data![0]!, patch); return evaluateControl(CONTROL_BY_ID.get(id)!, d, now).status; };
  it.each([
    ['report-only', { state: 'enabledForReportingButNotEnforced' }], ['MFA or compliant device', { grantControls: ['mfa', 'compliantDevice'], grantOperator: 'OR' }],
    ['one application', { includeApps: ['Office365'] }], ['narrowed by location', { narrowed: true }], ['one group', { includeUsers: [], includeGroups: ['x'] }],
  ])('%s is not full MFA', (_n, p) => expect(test(p)).toBe('FAIL'));
  it('MFA and compliant device is', () => expect(test({ grantControls: ['mfa', 'compliantDevice'], grantOperator: 'AND' })).toBe('PASS'));
  it('authentication strength is', () => expect(test({ grantControls: [], authenticationStrength: 'Phishing-resistant MFA' })).toBe('PASS'));
});

describe('scoring', () => {
  it('does not reward missing data', () => {
    const d = generateDatasets(weak, now), full = score(runAssessment(d, now)), blind = score(runAssessment(withStatus(d, ['caPolicies'], 'forbidden'), now));
    expect(blind.coverage).toBeLessThan(full.coverage);
    expect(blind.lines.filter((l) => l.status === 'UNKNOWN').every((l) => l.credit === 0)).toBe(true);
  });
  it('has no score when nothing was assessed', () => {
    const s = score(runAssessment(withStatus(clean(), DATASET_KEYS, 'forbidden'), now));
    expect(s).toMatchObject({ value: null, coverage: 0 });
  });
  it('gives a clean tenant 100', () => { const r = runAssessment(clean(), now); expect(score(r).value).toBe(100); expect(copilotScore(r).value).toBe(100); });
});

describe('risk graph', () => {
  const d = generateDatasets(weak, now), g = buildRiskGraph(d, now);
  it('only links existing nodes, and every edge names a source record', () => {
    const ids = new Set(g.nodes.map((n) => n.id));
    for (const e of g.edges) { expect(ids.has(e.from) && ids.has(e.to)).toBe(true); expect(e.source.record).toBeTruthy(); }
    for (const c of g.chains) { c.nodeIds.forEach((n) => expect(ids.has(n)).toBe(true)); expect(c.evidence.length).toBeGreaterThan(0); }
  });
  it('agrees with the controls it cites', () => {
    const res = new Map(runAssessment(d, now).map((r) => [r.controlId, r.status]));
    for (const c of g.chains) for (const id of c.controlIds) expect(['FAIL', 'WARNING']).toContain(res.get(id));
  });
  it('explains the priority', () => { for (const c of g.chains) expect(c.priority.total).toBe(Math.min(100, c.priority.factors.reduce((t, f) => t + f.points, 0))); });
  it('invents nothing without data', () => {
    const e = buildRiskGraph(withStatus(d, DATASET_KEYS, 'forbidden'), now);
    expect(e.nodes).toHaveLength(0); expect(e.chains).toHaveLength(0); expect(e.missing.length).toBeGreaterThan(5);
  });
  it('is empty of chains on a clean tenant', () => expect(buildRiskGraph(clean(weak), now).chains).toHaveLength(0));
  it('ranks fixes', () => expect(fixLeverage(g.chains)[0]!.chains).toBeGreaterThan(1));
});

describe('comparison', () => {
  const r = (status: 'PASS' | 'FAIL' | 'UNKNOWN') => [{ controlId: 'CA-001', status, summary: '', evidence: [], affected: [], assessedAt: '' }];
  it('losing visibility is not a fix', () => expect(compareResults(r('FAIL'), r('UNKNOWN'))[0]!.kind).toBe('visibility'));
  it('a pass is', () => expect(compareResults(r('FAIL'), r('PASS'))[0]!.kind).toBe('resolved'));
  it('unknown to fail is new', () => expect(compareResults(r('UNKNOWN'), r('FAIL'))[0]!.kind).toBe('new'));
});
