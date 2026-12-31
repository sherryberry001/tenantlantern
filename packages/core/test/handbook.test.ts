import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { type Block, buildReport, type Datasets, handbook, HANDBOOK_ROWS, REPORT_KINDS, type ReportKind, questionBlocks, reportToDocx, runAssessment, securityQuestions, withKinds } from '../src/index';

const now = new Date('2026-12-30T09:00:00Z'), demo = (i = 0) => structuredClone(generateDatasets(PROFILES[i]!, now));
/** Everything in one chapter. */
const chapter = (blocks: Block[], title: string) => { const a = blocks.findIndex((b) => b.type === 'heading' && b.text === title), rest = blocks.slice(a + 1), z = rest.findIndex((b) => b.type === 'heading'); expect(a, title).toBeGreaterThanOrEqual(0); return z < 0 ? rest : rest.slice(0, z); };
const rows = (blocks: Block[], title: string, nth = 0) => (chapter(blocks, title).filter((b) => b.type === 'table')[nth] as Extract<Block, { type: 'table' }>).rows;

describe('tenant handbook', () => {
  it('agrees with the raw records', () => {
    for (const [i] of PROFILES.entries()) {
      const d = demo(i), b = handbook(d, now, 90).blocks; expect(rows(b, 'Administrators').length).toBe(new Set(d.roleAssignments.data!.map((r) => r.principalId)).size); expect(rows(b, 'Sign-in rules').map((r) => r[0])).toEqual(d.caPolicies.data!.map((p) => p.displayName));
      expect(rows(b, 'Teams and groups').length).toBe(Math.min(HANDBOOK_ROWS, d.groups.data!.length)); expect(rows(b, 'Secrets and certificates').length).toBe(d.applications.data!.flatMap((a) => a.credentials).length); expect(rows(b, 'Licences').length).toBe(d.skus.data!.length);
      expect(rows(b, 'Accounts')[1]).toEqual(['Guests', d.users.data!.filter((u) => u.userType === 'Guest').length.toLocaleString('en-US')]);
      for (const x of b) if (x.type === 'table') { expect(x.rows.length).toBeGreaterThan(0); for (const r of x.rows) { expect(r).toHaveLength(x.columns.length); expect(r.join()).not.toMatch(/undefined|\[object|NaN/); } }
    }
  });
  it('says that something is unknown instead of leaving the chapter out', () => {
    const full = handbook(demo(), now, 90).blocks.filter((b) => b.type === 'heading');
    for (const status of ['forbidden', 'gone'] as const) {
      const d = demo() as unknown as Record<string, unknown>; for (const k of Object.keys(d)) if (status === 'gone') delete d[k]; else d[k] = { ...(d[k] as object), status, data: null };
      const h = handbook(d as unknown as Datasets, now, 90); expect(h.blocks.filter((b) => b.type === 'heading')).toEqual(full); expect(h.blocks.filter((b) => b.type === 'table')).toHaveLength(1); expect(h.blocks.filter((b) => b.type === 'text' && b.text.includes('not known'))).toHaveLength(full.length - 1); expect(h.summary.join()).not.toMatch(/\b0 /);
    }
    const d = demo(); d.groups.status = 'partial'; expect(chapter(handbook(d, now, 90).blocks, 'Teams and groups')[0]).toMatchObject({ text: expect.stringContaining('Not everything could be read') });
  });
  it('names what accounts are used for, and counts what does not fit', () => {
    const d = demo(), u = d.users.data![0]!, g = d.groups.data![0]!; d.groups.data = Array.from({ length: HANDBOOK_ROWS + 5 }, (_, i) => ({ ...g, id: `g${i}` }));
    const b = handbook(withKinds(d, { [u.id]: 'emergency' }), now, 90).blocks; expect(rows(b, 'Accounts with a special use')).toEqual([[u.displayName, u.userPrincipalName, 'Emergency account']]); expect(chapter(b, 'Teams and groups').at(-1)).toEqual({ type: 'text', text: 'And 5 more, which are in Lantern.' });
    expect(JSON.stringify(handbook(d, now, 90).blocks)).toContain('That does not mean that there are none');
  });
});
describe('reports as Word', () => {
  const d = demo(), a = runAssessment(d, now), input = { tenant: 'Åkermark & <Søn>\u0001', demo: true, assessedAt: now.toISOString(), generatedAt: now.toISOString(), currency: 'USD', results: a, chains: [], datasetStatus: {}, licences: null, remediation: [], history: [{ date: '2026-11-01T00:00:00.000Z', security: 20, copilot: null, coverage: 90 }, { date: '2026-12-01T00:00:00.000Z', security: 30, copilot: 25, coverage: 100 }], handbook: handbook(d, now, 90), questions: questionBlocks(securityQuestions(d, a, now, 90, 'sv'), 'sv') };
  const files = (Object.keys(REPORT_KINDS) as ReportKind[]).map((k) => [k, reportToDocx(buildReport(k, input))] as const);
  it.each(files)('%s has every cell, and every table fits the page', (k, file) => {
    const xml = strFromU8(unzipSync(file)['word/document.xml']!), r = buildReport(k, input); expect(xml).toContain('Åkermark &amp; &lt;Søn&gt;<'); expect(xml).toContain('Demo data.');
    for (const b of r.blocks) if (b.type === 'heading') expect(xml).toContain(b.text.replace(/&/g, '&amp;'));
    for (const [, grid] of xml.matchAll(/<w:tblGrid>(.*?)<\/w:tblGrid>/g)) { const w = [...grid!.matchAll(/w:w="(\d+)"/g)].map((m) => Number(m[1])); expect(w.reduce((x, y) => x + y, 0)).toBe(9638); expect(Math.min(...w)).toBeGreaterThan(400); }
    expect(xml.match(/<w:tr>/g)?.length ?? 0).toBe(r.blocks.reduce((n, b) => n + (b.type === 'table' && b.rows.length ? b.rows.length + 1 : b.type === 'facts' || b.type === 'bars' ? b.items.length + 1 : b.type === 'trend' ? b.points.length + 1 : 0), 0));
  });
  it('says so when the raw data is gone', () => expect(JSON.stringify(buildReport('handbook', { ...input, handbook: null }).blocks)).toContain('no longer stored'));
  it.skipIf(spawnSync('xmllint', ['--version']).status !== 0)('is well-formed in every part', () => { const dir = mkdtempSync(join(tmpdir(), 'lantern-docx-')); const parts = files.flatMap(([k, file]) => Object.entries(unzipSync(file)).map(([name, x]) => { const f = join(dir, `${k}-${name.replace(/\W/g, '_')}`); writeFileSync(f, x); return f; })); expect(parts.length).toBeGreaterThan(files.length); execFileSync('xmllint', ['--noout', ...parts]); });
});
