import { briefing, type BriefingItem, type BriefingPoint, isSettled } from './briefing';
import { changeReport, type ChangeReportInput } from './change-report';
import { CONTROL_BY_ID } from './controls';
import { DATASETS } from './datasets';
import type { LicenceAnalysis } from './licensing';
import { ENGINE_VERSION, PRODUCT } from './product';
import type { RiskChain } from './risk-graph';
import { copilotScore, prioritise, score, summarise } from './scoring';
import type { ControlResult, DatasetKey, DatasetStatus } from './types';
import { CATEGORY_LABELS } from './types';

export const REPORT_KINDS = {
  executive: { title: 'Executive security report', description: 'Score, main risks and priorities on a few pages.' },
  monthly: { title: 'Monthly report for management', description: 'What got better, what is left, who does what and what needs a decision. Short and without technical terms where possible.' },
  changes: { title: 'Change report', description: 'What changed in access, settings and email domains, who did it and what was said about it. For a manager or an auditor.' },
  technical: { title: 'Technical assessment report', description: 'Every control with result, evidence and affected objects.' },
  copilot: { title: 'Copilot readiness report', description: 'Readiness by area and a prioritised improvement plan.' },
  sharepoint: { title: 'SharePoint governance report', description: 'Sharing, ownership and oversharing findings.' },
  licensing: { title: 'Licence optimisation report', description: 'Inventory, unused licences and estimated savings.' },
  compliance: { title: 'Compliance evidence report', description: 'Results grouped by framework reference.' },
  remediation: { title: 'Remediation progress report', description: 'Status, owner and due date for open work.' },
  questions: { title: 'Answers to security questions', description: 'What insurance companies and customers often ask, answered from the evidence, and what you have to answer yourself. Best as Word.' },
  handbook: { title: 'Tenant handbook', description: 'How the tenant is set up: administrators, sign-in rules, apps, domains, licences and teams. For a handover or an audit, best as Word.' },
} as const;
export type ReportKind = keyof typeof REPORT_KINDS;

export type Block =
  | { type: 'heading'; text: string }
  | { type: 'text'; text: string }
  | { type: 'facts'; items: [string, string][] }
  | { type: 'bars'; items: { label: string; value: number | null }[] }
  | { type: 'trend'; points: TrendValue[] }
  | { type: 'table'; columns: string[]; rows: string[][] };
export interface TrendValue { date: string; security: number | null; copilot: number | null; coverage: number }
export interface ReportDocument {
  kind: ReportKind; title: string; tenant: string; demo: boolean; assessedAt: string; generatedAt: string;
  /** The number shown largest, if the report has one. */
  headline: { label: string; value: number | null } | null;
  /** The report in a few plain sentences, for people who read nothing else. */
  summary: string[];
  blocks: Block[]; methodology: string[]; limitations: string[];
}
export interface RemediationRow { controlId: string; status: string; assignee: string | null; dueDate: string | null }
export interface ReportInput {
  tenant: string; demo: boolean; assessedAt: string; generatedAt: string; currency: string;
  results: ControlResult[]; chains: RiskChain[]; datasetStatus: Partial<Record<DatasetKey, DatasetStatus>>;
  licences: LicenceAnalysis | null; remediation: (RemediationRow & { acceptedUntil?: string | null })[];
  /** Only the change report uses it. */ changes?: ChangeReportInput | null;
  /** Needs the raw evidence, which is only kept for the latest assessments. */ handbook?: { summary: string[]; blocks: Block[] } | null;
  /** The same goes for the answers to security questions. */ questions?: { summary: string[]; blocks: Block[] } | null;
  /** About a month earlier, or the closest there is. Only the monthly report uses it. */ before?: BriefingPoint | null;
  /** Stored assessments up to and including this one, oldest first. */
  history: TrendValue[];
}
const t = (id: string) => CONTROL_BY_ID.get(id)?.title ?? id;
const out = (v: number | null) => (v === null ? 'Not available' : `${v} of 100`);
const some = (n: number, one: string, many: string) => `${n === 0 ? 'No' : n} ${n === 1 ? one : many}`;
const findings = (rs: ControlResult[]): Block => ({
  type: 'table', columns: ['Control', 'Title', 'Severity', 'Status', 'Finding'],
  rows: rs.map((r) => [r.controlId, t(r.controlId), CONTROL_BY_ID.get(r.controlId)!.severity, r.status, r.summary]),
});
const plan = (rs: ControlResult[]): Block => ({
  type: 'table', columns: ['#', 'Control', 'Action', 'Effort', 'Impact'],
  rows: rs.map((r, i) => { const c = CONTROL_BY_ID.get(r.controlId)!; return [String(i + 1), c.id, c.remediation.summary, c.remediation.effort, c.remediation.impact]; }),
});

const long = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const WORK: Record<string, string> = { open: 'Not started', in_progress: 'In progress', awaiting_approval: 'Waiting for approval', approved: 'Approved, not done yet' }, EFFORT: Record<string, string> = { low: 'Little', medium: 'Some', high: 'A lot' };
/** For people who decide and pay, not for people who configure. Everything in it comes from stored results. */
function monthly(d: ReportInput): Pick<ReportDocument, 'headline' | 'summary' | 'blocks'> & { limits: string[] } {
  const today = d.generatedAt.slice(0, 10), s = score(d.results), work = d.remediation.map((w) => ({ ...w, acceptedUntil: w.acceptedUntil ?? null })), before = d.before ?? null, by = new Map(work.map((w) => [w.controlId, w])), blocks: Block[] = [];
  const b = briefing({ tenant: d.tenant, today, now: { at: d.assessedAt, score: s.value, coverage: s.coverage, results: d.results }, before, chains: d.chains, work, access: null }), since = before ? long(before.at) : '', apart = before ? Math.round((Date.parse(d.assessedAt) - Date.parse(before.at)) / 86_400_000) : 0;
  const isOpen = new Set(d.results.filter((r) => r.status === 'FAIL' || r.status === 'WARNING').map((r) => r.controlId)), MAX = 6;
  const list = (heading: string, items: BriefingItem[], note: (i: BriefingItem) => string, levels = true) => { if (!items.length) return; blocks.push({ type: 'heading', text: heading }, { type: 'table', columns: levels ? ['What', 'Severity', 'Now'] : ['What', 'Now'], rows: items.slice(0, MAX).map((i) => (levels ? [i.title, i.severity, note(i)] : [i.title, note(i)])) }); if (items.length > MAX) blocks.push({ type: 'text', text: `And ${items.length - MAX} more.` }); };
  blocks.push({ type: 'facts', items: [['Open findings', String(b.open)], ['Now in place', before ? String(b.better.length) : 'n/a'], ['No longer in place', before ? String(b.worse.length) : 'n/a'], ['Late tasks', String(b.overdue)]] });
  if (d.history.filter((h) => h.security !== null).length > 1) blocks.push({ type: 'heading', text: 'Score over time' }, { type: 'trend', points: d.history.slice(-24) });
  list(`Now in place, since ${since}`, b.better, (i) => i.note || 'Done', false); // a level on something that is fixed reads as an alarm
  list(`No longer in place, since ${since}`, b.worse, (i) => i.note); list('Found now, could not be checked before', b.found, (i) => i.note);
  if (b.next.length) blocks.push({ type: 'heading', text: 'Most important now' }, { type: 'table', columns: ['Do this', 'Why it matters', 'Work', 'Owner'], rows: b.next.map((x) => [x.title, `${x.note} ${x.why}`, EFFORT[x.effort] ?? x.effort, by.get(x.controlId)?.assignee ?? 'Nobody yet']) });
  const doing = work.filter((w) => isOpen.has(w.controlId) && !isSettled(w, today) && (w.assignee || w.dueDate || w.status !== 'open')).sort((x, y) => (x.dueDate ?? '9').localeCompare(y.dueDate ?? '9') || x.controlId.localeCompare(y.controlId));
  if (doing.length) blocks.push({ type: 'heading', text: 'Who does what' }, { type: 'table', columns: ['Task', 'Owner', 'Due', 'Progress'], rows: doing.slice(0, 12).map((w) => [CONTROL_BY_ID.get(w.controlId)!.remediation.summary, w.assignee ?? 'Nobody yet', w.dueDate ? `${long(w.dueDate)}${w.dueDate < today ? ', late' : ''}` : 'No date', WORK[w.status] ?? WORK.open!]) });
  if (doing.length > 12) blocks.push({ type: 'text', text: `And ${doing.length - 12} more in Remediation.` });
  const accepted = work.filter((w) => isOpen.has(w.controlId) && w.status === 'risk_accepted' && isSettled(w, today));
  if (accepted.length) blocks.push({ type: 'heading', text: 'Risks you have accepted' }, { type: 'table', columns: ['Risk', 'What it says now', 'Accepted until'], rows: accepted.map((w) => [t(w.controlId), d.results.find((r) => r.controlId === w.controlId)!.summary, w.acceptedUntil ? long(w.acceptedUntil) : 'No end date']) });
  const nobody = b.next.filter((x) => !by.get(x.controlId)?.assignee).length;
  return { blocks, headline: { label: 'Security score', value: s.value }, summary: [b.headline, s.value === null ? 'The security score could not be calculated, because no check could be read.' : `The security score is ${s.value} of 100${before && before.score !== null ? before.score === s.value ? `, the same as on ${since}` : `. It was ${before.score} on ${since}` : ''}.`,
      ...(b.next[0] ? [`Most important now: ${b.next[0].title}`] : ['Nothing is open in the data that could be read.']), ...(nobody ? [`Decide who takes ${nobody === b.next.length ? nobody === 1 ? 'it' : `the ${nobody} most important tasks` : `${nobody} of the ${b.next.length} most important tasks`}. Nobody has ${nobody === 1 ? 'it' : 'them'} yet.`] : []), ...(b.overdue ? [`${some(b.overdue, 'task is', 'tasks are')} late.`] : []), ...(s.value !== null && s.coverage < 100 ? [`Only ${s.coverage}% of the checks could be read. The rest is unknown, not safe.`] : [])],
    limits: [...b.caveats.filter((c) => !c.startsWith('Changes in access') && !c.includes('of the checks by weight could be read. The rest')), ...(before && before.coverage !== s.coverage ? [`${before.coverage}% of the checks by weight could be read on ${since}, and ${s.coverage}% now, so the two scores are not based on the same checks.`] : []), ...(before && Math.abs(apart - 30) > 10 ? [`There is no stored assessment from a month before, so this compares with one from ${apart === 0 ? 'the same day' : `${some(apart, 'day', 'days')} before`}.`] : [])] };
}

export function buildReport(kind: ReportKind, d: ReportInput): ReportDocument {
  const s = score(d.results), sum = summarise(d.results), open = prioritise(d.results);
  const blind = d.results.filter((r) => r.status === 'UNKNOWN' || r.status === 'ERROR');
  const b: Block[] = [];
  const scoreFacts: [string, string][] = [['Coverage', `${s.coverage}%`], ['Open findings', String(open.length)], ['Not assessed', String(blind.length)]];

  const plain = (what: string, value: number | null, coverage: number, first: ControlResult | undefined): string[] => [
    value === null ? `The ${what} could not be calculated, because no control could be assessed.` : `The ${what} is ${value} of 100, based on ${coverage}% of the controls by weight.`,
    ...(first ? [`Start here: ${CONTROL_BY_ID.get(first.controlId)!.remediation.summary} (${first.controlId})`] : []),
  ];
  let headline: ReportDocument['headline'] = null, summary: string[] = [], limits: string[] = [];
  if (kind === 'monthly') { const m = monthly(d); headline = m.headline; summary = m.summary; limits = m.limits; b.push(...m.blocks); }
  if (kind === 'executive' || kind === 'technical') {
    const [head, ...next] = plain('security score', s.value, s.coverage, open[0]), top = d.chains[0];
    headline = { label: 'Security score', value: s.value };
    summary = [head!, open.length ? `${some(open.length, 'finding is', 'findings are')} open: ${Object.entries(sum.severity).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ')}.` : 'No findings are open.',
      ...(top ? [`The most serious combination: ${top.title}. ${top.why}`] : []), ...next,
      ...(blind.length ? [`${some(blind.length, 'control', 'controls')} could not be assessed, so the picture is not complete.`] : [])];
  } else if (kind === 'copilot') {
    const c = copilotScore(d.results), weakest = c.pillars.filter((p) => p.score.value !== null).sort((x, y) => x.score.value! - y.score.value!)[0];
    const [head, ...next] = plain('Copilot readiness score', c.value, c.coverage, open.find((r) => CONTROL_BY_ID.get(r.controlId)!.copilot));
    headline = { label: 'Copilot readiness', value: c.value };
    summary = [head!, ...(weakest ? [`The weakest area is ${weakest.label}, with ${weakest.score.value} of 100.`] : []), ...next];
  }
  if (kind === 'executive') {
    b.push({ type: 'facts', items: [...scoreFacts, ['Copilot readiness', out(sum.copilot)]] }, { type: 'heading', text: 'Findings by severity' },
      { type: 'facts', items: Object.entries(sum.severity).map(([k, v]) => [k, String(v)]) },
      { type: 'heading', text: 'Score by area' }, { type: 'bars', items: [...new Set(d.results.map((r) => CONTROL_BY_ID.get(r.controlId)!.category))].map((k) => ({ label: CATEGORY_LABELS[k], value: score(d.results.filter((r) => CONTROL_BY_ID.get(r.controlId)!.category === k)).value })) },
      ...(d.history.filter((h) => h.security !== null).length > 1 ? [{ type: 'heading' as const, text: 'Score over time' }, { type: 'trend' as const, points: d.history }] : []),
      { type: 'heading', text: 'Most important findings' }, findings(open.slice(0, 8)));
    if (d.chains.length) b.push({ type: 'heading', text: 'Combined risks' }, { type: 'table', columns: ['Priority', 'Risk', 'Why it matters'], rows: d.chains.slice(0, 5).map((c) => [String(c.priority.total), c.title, c.why]) });
    b.push({ type: 'heading', text: 'Recommended order' }, plan(open.slice(0, 8)));
  } else if (kind === 'technical') {
    b.push({ type: 'facts', items: scoreFacts });
    const cats = [...new Set(d.results.map((r) => CONTROL_BY_ID.get(r.controlId)!.category))];
    for (const c of cats) b.push({ type: 'heading', text: CATEGORY_LABELS[c] }, findings(d.results.filter((r) => CONTROL_BY_ID.get(r.controlId)!.category === c)));
    b.push({ type: 'heading', text: 'Affected objects' }, { type: 'table', columns: ['Control', 'Type', 'Name', 'Detail'], rows: open.flatMap((r) => r.affected.map((a) => [r.controlId, a.type, a.name, a.detail ?? ''])) });
    b.push({ type: 'heading', text: 'Evidence' }, { type: 'table', columns: ['Control', 'Source', 'Evidence', 'Value'], rows: d.results.flatMap((r) => r.evidence.map((e) => [r.controlId, DATASETS[e.dataset].label, e.label, String(e.value)])) });
  } else if (kind === 'copilot') {
    const c = copilotScore(d.results);
    b.push({ type: 'facts', items: [['Coverage', `${c.coverage}%`], ['Findings that affect Copilot', String(open.filter((r) => CONTROL_BY_ID.get(r.controlId)!.copilot).length)]] },
      { type: 'text', text: 'This is an independent assessment by Lantern. It is not a Microsoft certification.' },
      { type: 'heading', text: 'Areas' }, { type: 'table', columns: ['Area', 'Weight', 'Score', 'Coverage', 'Why it matters'], rows: c.pillars.map((p) => [p.label, `${p.weight}%`, p.score.value === null ? 'Not assessed' : String(p.score.value), `${p.score.coverage}%`, p.why]) },
      { type: 'heading', text: 'Improvement plan' }, plan(open.filter((r) => CONTROL_BY_ID.get(r.controlId)!.copilot)));
    const x = d.chains.filter((r) => r.affectsCopilot);
    if (x.length) b.push({ type: 'heading', text: 'Combined risks that affect Copilot' }, { type: 'table', columns: ['Priority', 'Risk', 'Why it matters'], rows: x.map((r) => [String(r.priority.total), r.title, r.why]) });
  } else if (kind === 'sharepoint') {
    const rs = d.results.filter((r) => ['sharepoint', 'data-governance'].includes(CONTROL_BY_ID.get(r.controlId)!.category));
    headline = { label: 'SharePoint and data', value: score(rs).value };
    b.push({ type: 'facts', items: [['Coverage', `${score(rs).coverage}%`], ['Open findings', String(open.filter((r) => rs.includes(r)).length)]] }, { type: 'heading', text: 'Controls' }, findings(rs),
      { type: 'heading', text: 'Affected sites and groups' }, { type: 'table', columns: ['Control', 'Type', 'Name', 'Detail'], rows: rs.flatMap((r) => r.affected.map((a) => [r.controlId, a.type, a.name, a.detail ?? ''])) });
  } else if (kind === 'licensing') {
    if (!d.licences) b.push({ type: 'text', text: 'Licence data was not collected for this assessment.' });
    else b.push({ type: 'facts', items: [['Estimated monthly saving', `${d.licences.monthly.toFixed(0)} ${d.currency}`], ['Estimated annual saving', `${d.licences.annual.toFixed(0)} ${d.currency}`], ['Licences to review', String(d.licences.reclaimable)]] },
      { type: 'text', text: `Savings are estimates based on prices entered in Lantern.${d.licences.unpriced.length ? ` No price is set for: ${d.licences.unpriced.join(', ')}.` : ''}` },
      { type: 'heading', text: 'Inventory' }, { type: 'table', columns: ['Product', 'Purchased', 'Assigned', 'Unassigned', 'Unused accounts', 'Overlapping', 'Monthly estimate'], rows: d.licences.rows.map((r) => [r.name, String(r.enabled), String(r.consumed), String(r.unassigned), String(r.unused), String(r.overlapping), r.monthlySaving === null ? 'No price' : r.monthlySaving.toFixed(0)]) });
  } else if (kind === 'compliance') {
    b.push({ type: 'text', text: 'Technical evidence only. It does not show that an organisation is compliant or certified.' });
    for (const f of ['NIST-CSF-2.0', 'ISO-27001-2022', 'GDPR'] as const) {
      b.push({ type: 'heading', text: f }, { type: 'table', columns: ['Reference', 'Control', 'Title', 'Status'], rows: d.results.flatMap((r) => CONTROL_BY_ID.get(r.controlId)!.frameworks.filter((x) => x.framework === f).map((x) => [x.ref, r.controlId, t(r.controlId), r.status])).sort((a, z) => a[0]!.localeCompare(z[0]!) || a[1]!.localeCompare(z[1]!)) });
    }
  } else if (kind === 'remediation') {
    const work = new Map(d.remediation.map((r) => [r.controlId, r]));
    const count = (st: string) => String(d.remediation.filter((r) => r.status === st).length);
    b.push({ type: 'facts', items: [['Open findings', String(open.length)], ['In progress', count('in_progress')], ['Resolved', count('resolved')], ['Risk accepted', count('risk_accepted')]] },
      { type: 'heading', text: 'Work items' }, { type: 'table', columns: ['Control', 'Title', 'Result', 'Work status', 'Owner', 'Due'], rows: d.results.filter((r) => work.has(r.controlId) || r.status === 'FAIL' || r.status === 'WARNING').map((r) => { const w = work.get(r.controlId); return [r.controlId, t(r.controlId), r.status, (w?.status ?? 'open').replace('_', ' '), w?.assignee ?? '', w?.dueDate ?? '']; }) });
  }
  if (kind === 'changes' && d.changes) { const c = changeReport(d.changes); summary = c.summary; limits = c.limits; b.push(...c.blocks); }
  if (kind === 'handbook') { summary = d.handbook?.summary ?? []; b.push(...(d.handbook?.blocks ?? [{ type: 'text' as const, text: 'The data behind this assessment is no longer stored. Run a new assessment to get the handbook.' }])); }
  if (kind === 'questions') { summary = d.questions?.summary ?? []; b.push(...(d.questions?.blocks ?? [{ type: 'text' as const, text: 'The data behind this assessment is no longer stored. Run a new assessment to get the answers.' }])); }
  const gaps = Object.entries(d.datasetStatus).filter(([, v]) => v !== 'ok').map(([k, v]) => `${DATASETS[k as DatasetKey].label}: ${v!.replace('_', ' ')}.`);
  return {
    kind, title: REPORT_KINDS[kind].title, tenant: d.tenant, demo: d.demo, assessedAt: d.assessedAt, generatedAt: d.generatedAt, headline, summary, blocks: b,
    methodology: kind === 'changes' ? [`${PRODUCT.name} ${PRODUCT.version}.`, 'Each assessment is compared with the one before. The priority follows fixed rules for what the change can lead to, and says nothing about whether someone meant it.', 'Answers come from people in Lantern. Each one is also in the audit log there.'] : kind === 'questions' ? [`${PRODUCT.name} ${PRODUCT.version}.`, 'Yes needs complete data and nothing left to do. Partly means that it is done for some. Data that is missing gives not known, never yes.', 'The questions are common ones in our own words, not from a certain company or standard.'] : kind === 'handbook' ? [`${PRODUCT.name} ${PRODUCT.version}.`, 'Everything comes from the settings and lists that Lantern read from Microsoft 365 and public DNS. How accounts are used is what someone has said in Lantern.'] : [`${PRODUCT.name} ${PRODUCT.version}, engine ${ENGINE_VERSION}.`, 'Score is earned weight divided by assessed weight. Weights: critical 10, high 6, medium 3, low 1. PASS earns full weight, WARNING half and FAIL none.', 'Controls that could not be assessed lower coverage. They are never counted as passed.'],
    limitations: [...(d.demo ? ['This report contains synthetic demo data about a fictional organisation.'] : []), ...limits, ...gaps, 'The assessment is a snapshot of configuration and activity at the time shown.', PRODUCT.disclaimer],
  };
}

/** Quotes every cell and neutralises values a spreadsheet would run as a formula. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let x = v === null || v === undefined ? '' : String(v);
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(x)) x = `'${x}`;
    return `"${x.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function reportToCsv(r: ReportDocument): string {
  const rows: string[][] = [[r.title], ['Tenant', r.tenant], ['Demo data', r.demo ? 'Yes' : 'No'], ['Assessed', r.assessedAt], ['Generated', r.generatedAt], ...(r.headline ? [[r.headline.label, r.headline.value === null ? 'Not available' : String(r.headline.value)]] : []), ...r.summary.map((x) => [x]), []];
  for (const b of r.blocks) {
    if (b.type === 'heading') rows.push([], [b.text]);
    else if (b.type === 'text') rows.push([b.text]);
    else if (b.type === 'facts') rows.push(...b.items);
    else if (b.type === 'bars') rows.push(...b.items.map((x) => [x.label, x.value === null ? 'Not assessed' : String(x.value)]));
    else if (b.type === 'trend') rows.push(['Date', 'Security', 'Copilot readiness', 'Coverage'], ...b.points.map((x) => [x.date.slice(0, 10), String(x.security ?? ''), String(x.copilot ?? ''), String(x.coverage)]));
    else rows.push(b.columns, ...b.rows);
  }
  rows.push([], ['Methodology'], ...r.methodology.map((x) => [x]), [], ['Limitations'], ...r.limitations.map((x) => [x]));
  return toCsv(rows);
}
