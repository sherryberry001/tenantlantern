import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { analyseLicences, buildReport, buildRiskGraph, CONTROL_BY_ID, generateScript, handbook, localAnswer, providerContext, questionBlocks, securityQuestions, redact, prioritise, REPORT_KINDS, reportToCsv, runAssessment, SCRIPT_TEMPLATES, summarise, toCsv, validateAnswer, type ReportKind } from '../src/index';

const now = new Date('2026-12-28T09:00:00Z'), p = PROFILES[0]!, d = generateDatasets(p, now), results = runAssessment(d, now), chains = buildRiskGraph(d, now).chains;
const ctx = { results, chains, assessedAt: now.toISOString() };

describe('scripts', () => {
  it('every template belongs to a control and is documented', () => {
    for (const t of SCRIPT_TEMPLATES) { expect(CONTROL_BY_ID.has(t.controlId)).toBe(true); expect(t.rollback && t.impact).toBeTruthy(); }
  });
  it('change scripts support -WhatIf and new policies start as report-only', () => {
    for (const t of SCRIPT_TEMPLATES.filter((x) => x.kind === 'change')) { const c = generateScript(t.controlId)!.code; expect(c).toContain('SupportsShouldProcess'); expect(c).toContain('$PSCmdlet.ShouldProcess'); }
    for (const id of ['CA-001', 'CA-002', 'CA-003', 'CA-005', 'CA-007']) expect(generateScript(id)!.code).toContain("'enabledForReportingButNotEnforced'");
  });
  it('leaves names and malformed IDs out of the code', () => {
    const c = generateScript('SP-007', [{ type: 'group', id: "x'; Remove-Item /", name: "'; evil" }, { type: 'group', id: '11111111-1111-4111-a111-111111111111', name: '$(evil)' }])!.code;
    expect(c).not.toMatch(/evil|Remove-Item/); expect(c).toContain('11111111-1111-4111-a111-111111111111');
  });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('leaves emergency and sync accounts on when it disables unused ones', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-off-')), id = (n: number) => `22222222-2222-4222-a222-22222222222${n}`;
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 's.ps1'), generateScript('ID-002', [1, 2, 3].map((n) => ({ type: 'user' as const, id: id(n), name: 'x' })))!.code.replace(/^#Requires.*$/gm, ''));
    writeFileSync(join(dir, 'run.ps1'), `function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }; function Get-MgUser { param($UserId) @{ UserPrincipalName = $UserId; AccountEnabled = $true } }; function Revoke-MgUserSignInSession {}
function Get-MgRoleManagementDirectoryRoleAssignment { param($Filter, [switch]$All) if ($Filter -like '*62e90394*') { @{ PrincipalId = '${id(1)}' }, @{ PrincipalId = 'other' } } else { @{ PrincipalId = '${id(2)}' } } }
function Update-MgUser { param($UserId, [switch]$AccountEnabled) Write-Host "OFF $UserId" }
& '${dir}/s.ps1' -Confirm:$false 3>&1`);
    const out = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString(); expect(out.match(/OFF .*/g)).toEqual([`OFF ${id(3)}`]); expect(out).toContain(`Skipped ${id(1)}`); expect(out).toContain(`Skipped ${id(2)}`);
    expect(generateScript('ID-003')!.code).not.toContain('$protected');
  });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('parses as PowerShell', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-ps-'));
    for (const t of SCRIPT_TEMPLATES) writeFileSync(join(dir, `${t.controlId}.ps1`), generateScript(t.controlId, results.find((r) => r.controlId === t.controlId)?.affected)!.code);
    const out = execFileSync('pwsh', ['-NoProfile', '-Command', `Get-ChildItem '${dir}' | ForEach-Object { $e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($_.FullName, [ref]$null, [ref]$e); $e | ForEach-Object { "$($_.Extent.File): $($_.Message)" } }; 'done'`]).toString().trim();
    expect(out).toBe('done');
  });
});

describe('assistant', () => {
  it.each(['Give me a summary', 'What should I fix first?', 'Are we ready for Copilot?', 'Which risks connect?', 'Explain PA-002', 'guest accounts', 'What could not be assessed?'])('answers "%s" with valid citations', (q) => {
    const a = localAnswer(q, ctx); expect(a.engine).toBe('local'); expect(a.text.length).toBeGreaterThan(40);
    for (const c of a.citations) expect(CONTROL_BY_ID.has(c)).toBe(true);
  });
  it('admits when it has no answer', () => expect(localAnswer('zzz qqq', ctx).text).toContain('nothing in it matches'));
  it('sends no names, accounts or IDs to a provider', () => {
    const marked = structuredClone(d); marked.caPolicies.data!.forEach((c) => { c.displayName = `SECRETNAME ${c.displayName}`; });
    const s = JSON.stringify(providerContext({ results: runAssessment(marked, now), chains: buildRiskGraph(marked, now).chains, assessedAt: ctx.assessedAt }));
    for (const u of d.users.data!) { expect(s).not.toContain(u.userPrincipalName); expect(s).not.toContain(u.displayName); }
    for (const g of d.groups.data!.filter((x) => x.displayName.includes(' '))) expect(s).not.toContain(g.displayName);
    expect(s).not.toContain('SECRETNAME');
    expect(s).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}/);
  });
  it('redacts free text', () => expect(redact('ann@x.example 11111111-1111-4111-a111-111111111111 eyJhbGciOi.eyJzdWIi.sig')).toBe('[account] [id] [token]'));
  it('rejects invented controls and answers without evidence', () => {
    expect(validateAnswer('Fix [ZZ-999].', ctx).ok).toBe(false); expect(validateAnswer('All is well.', ctx).ok).toBe(false); expect(validateAnswer('MFA is missing [PA-002].', ctx).ok).toBe(true);
  });
});

describe('licences', () => {
  it('counts each reclaimable licence once', () => {
    const a = analyseLicences(d.users.data!, d.skus.data!, p.prices, now, 90);
    for (const r of a.rows) expect(r.monthlySaving).toBeCloseTo((r.unassigned + r.unused + r.overlapping) * r.price!);
    expect(a.annual).toBeCloseTo(a.monthly * 12); expect(a.unpriced).toEqual([]);
  });
  it('does not guess a price', () => { const a = analyseLicences(d.users.data!, d.skus.data!, {}, now, 90); expect(a.monthly).toBe(0); expect(a.unpriced.length).toBe(a.rows.length); });
});

describe('reports', () => {
  const input = { changes: { days: 90, end: now.toISOString(), cut: false, assessments: [{ at: now.toISOString(), previous: '2026-12-01T00:00:00.000Z', gaps: [] }], changes: [{ seenAt: now.toISOString(), priority: 'high' as const, what: 'Role given', who: 'A', detail: 'B', byName: null, byAt: null, logRead: true, answer: null, answeredBy: null, answeredAt: null, note: '', still: null }] }, handbook: handbook(d, now, 90), questions: questionBlocks(securityQuestions(d, results, now, 90), 'en'), tenant: p.name, demo: true, assessedAt: now.toISOString(), generatedAt: now.toISOString(), currency: 'USD', results, chains, datasetStatus: { users: 'partial' as const }, licences: analyseLicences(d.users.data!, d.skus.data!, p.prices, now, 90), remediation: [], history: [{ date: '2026-11-01T00:00:00.000Z', security: 20, copilot: null, coverage: 90 }, { date: '2026-12-01T00:00:00.000Z', security: 30, copilot: 25, coverage: 100 }] };
  it.each(Object.keys(REPORT_KINDS) as ReportKind[])('%s is complete and labelled', (k) => {
    const r = buildReport(k, input);
    expect(r.blocks.length).toBeGreaterThan(1); expect(r.limitations.join(' ')).toMatch(/synthetic demo data/); expect(r.limitations.join(' ')).toMatch(/partial/);
    for (const b of r.blocks) if (b.type === 'table') for (const row of b.rows) expect(row).toHaveLength(b.columns.length);
    expect(reportToCsv(r)).toContain(p.name);
  });
  it('says the main points in plain sentences', () => {
    const r = buildReport('executive', input), text = r.summary.join(' ');
    expect(r.headline).toEqual({ label: 'Security score', value: summarise(results).overall }); expect(text).toContain(chains[0]!.title); expect(text).toMatch(/Start here: .+ \([A-Z]+-\d+\)/);
    expect(r.blocks.some((b) => b.type === 'trend')).toBe(true); expect(buildReport('executive', { ...input, history: [] }).blocks.some((b) => b.type === 'trend')).toBe(false);
  });
  it('does not call a tenant without data secure', () => {
    const blind = results.map((r) => ({ ...r, status: 'UNKNOWN' as const, affected: [] })), r = buildReport('executive', { ...input, results: blind, chains: [] });
    expect(r.headline!.value).toBeNull(); expect(r.summary.join(' ')).toMatch(/could not be calculated.*could not be assessed/);
  });
  it('the monthly report says what changed, who does what and what nobody has', () => {
    const open = prioritise(results), [a, b2, c] = open.map((r) => r.controlId) as [string, string, string], before = { at: '2026-11-15T00:00:00.000Z', score: 20, coverage: 100, results: results.map((r) => (r.controlId === c ? { ...r, status: 'PASS' as const } : r.status === 'PASS' && r.controlId === 'CA-001' ? { ...r, status: 'FAIL' as const } : r)) };
    const work = [{ controlId: a, status: 'in_progress', assignee: 'Maya', dueDate: '2020-01-01' }, { controlId: b2, status: 'risk_accepted', assignee: null, dueDate: null, acceptedUntil: '2099-01-01' }], r = buildReport('monthly', { ...input, before, remediation: work }), text = JSON.stringify(r);
    const table = (h: RegExp) => { const i = r.blocks.findIndex((x) => x.type === 'heading' && h.test(x.text)), t = r.blocks[i + 1]; return i >= 0 && t?.type === 'table' ? t.rows : null; };
    expect(table(/^No longer in place/)!.length).toBeGreaterThan(0); expect(table(/^Who does what/)).toEqual([[expect.any(String), 'Maya', '1 January 2020, late', 'In progress']]); expect(table(/^Risks you have accepted/)![0]![2]).toBe('1 January 2099'); expect(table(/^Most important now/)!.map((x) => x[3])).toEqual(['Maya', 'Nobody yet', 'Nobody yet']);
    expect(r.summary.join(' ')).toContain('It was 20 on 15 November 2026.'); expect(r.summary.join(' ')).toContain('Decide who takes 2 of the 3'); expect(text).not.toMatch(/undefined|null of|\b[A-Z]{2,3}-\d{3}\b/);
  });
  it('the monthly report never invents a comparison, or a good month without data', () => {
    const first = buildReport('monthly', { ...input, before: null }); expect(first.summary[0]).toContain('first assessment'); expect(JSON.stringify(first.blocks)).not.toMatch(/since/);
    const near = buildReport('monthly', { ...input, before: { at: now.toISOString(), score: 20, coverage: 50, results } }).limitations.join(' '); expect(near).toContain('no stored assessment from a month before, so this compares with one from the same day.'); expect(near).toContain('not based on the same checks');
    const blind = results.map((r) => ({ ...r, status: 'UNKNOWN' as const, affected: [] })), b = buildReport('monthly', { ...input, results: blind, chains: [], before: { at: '2026-11-15T00:00:00.000Z', score: 20, coverage: 100, results } }); expect(b.headline!.value).toBeNull(); expect(b.limitations.join(' ')).toContain('could not be read this time');
  });
  it('the monthly report says up front when part of the tenant could not be read', () => { const part = results.map((r, i) => (i % 3 ? r : { ...r, status: 'UNKNOWN' as const, affected: [] })); expect(buildReport('monthly', { ...input, results: part }).summary.at(-1)).toMatch(/^Only \d+% of the checks could be read/); expect(buildReport('monthly', input).summary.join(' ')).not.toContain('Only 100%'); });
  it('technical report lists every control', () => {
    const t = JSON.stringify(buildReport('technical', input)); for (const r of results) expect(t).toContain(r.controlId);
  });
  it('neutralises spreadsheet formulas', () => expect(toCsv([['=HYPERLINK("x")', '+1', '-1', '@a', 'ok', -5]])).toBe('\uFEFF"\'=HYPERLINK(""x"")","\'+1","\'-1","\'@a","ok","-5"\r\n'));
});
