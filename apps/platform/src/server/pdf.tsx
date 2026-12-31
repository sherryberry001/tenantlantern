import 'server-only';
import { type Block, PRODUCT, type ReportDocument } from '@lantern/core';
import { Circle, Document, Font, G, Line, Page, Path, Polyline, Rect, renderToBuffer, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';

Font.registerHyphenationCallback((word) => [word]);
/* No lineHeight here. The renderer multiplies it again for every page it adds, and long reports then fail. */
const C = { ink: '#141821', ink2: '#4b5363', ink3: '#626b7d', line: '#e2e5ec', soft: '#f5f6f9', accent: '#5b46d6', accentSoft: '#eeebfd', night: '#14121f', green: '#0f6b4a' };
const BOLD = 'Helvetica-Bold';
const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 52, paddingHorizontal: 40, fontSize: 9, fontFamily: 'Helvetica', color: C.ink },
  hero: { marginTop: -44, marginHorizontal: -40, paddingHorizontal: 40, paddingTop: 30, paddingBottom: 26, backgroundColor: C.night, color: '#ffffff', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 26 }, title: { fontSize: 23, fontFamily: BOLD, marginBottom: 7 }, tenant: { fontSize: 13, marginBottom: 12 }, dates: { fontSize: 8, color: '#b9b5cc', marginBottom: 2 },
  demo: { backgroundColor: C.accentSoft, padding: 7, marginTop: 14, borderRadius: 3 }, lead: { marginTop: 18, marginBottom: 16 }, leadT: { fontSize: 13, fontFamily: BOLD, marginBottom: 8 }, leadLi: { fontSize: 10.5, marginBottom: 6 },
  h: { fontSize: 13, fontFamily: BOLD, marginTop: 20, marginBottom: 8 },
  facts: { flexDirection: 'row', gap: 6 }, fact: { flexGrow: 1, flexBasis: 0, backgroundColor: C.soft, borderRadius: 4, padding: 9 }, factL: { color: C.ink2, fontSize: 8, flexDirection: 'row' }, factV: { fontSize: 16, fontFamily: BOLD, marginTop: 4 },
  bar: { flexDirection: 'row', alignItems: 'center', marginBottom: 7 }, track: { flexGrow: 1, height: 7, backgroundColor: '#e9ebf1', borderRadius: 3.5 }, fill: { height: 7, backgroundColor: C.accent, borderRadius: 3.5 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: C.line, paddingVertical: 5 }, head: { backgroundColor: C.soft, borderBottomWidth: 0 }, th: { fontFamily: BOLD, color: C.ink2 }, td: { paddingHorizontal: 5, fontSize: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingHorizontal: 5, fontSize: 8 },
  foot: { position: 'absolute', bottom: 24, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', color: C.ink3, fontSize: 7.5 }, li: { marginBottom: 5, color: C.ink2 },
});
/** The built-in PDF fonts cover Latin-1. Other characters are replaced so that they never vanish silently. */
const safe = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\u0009\u000A\u0020-\u007E\u00A0-\u00FF]/g, '?');
const LABEL: Record<string, string> = { PASS: 'Pass', FAIL: 'Fail', WARNING: 'Warning', UNKNOWN: 'Unknown', ERROR: 'Error', NOT_APPLICABLE: 'Not applicable', critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
/* Every level has its own shape as well as a colour, so a black and white print works too. */
const MARK: Record<string, [color: string, shape: 'octagon' | 'triangle' | 'diamond' | 'down' | 'tick' | 'cross' | 'ring' | 'dash']> = {
  critical: ['#b3182f', 'octagon'], high: ['#a8420a', 'triangle'], medium: ['#7d5a00', 'diamond'], low: ['#2a62ab', 'down'],
  PASS: [C.green, 'tick'], FAIL: ['#b3182f', 'cross'], WARNING: ['#7d5a00', 'triangle'], UNKNOWN: [C.ink2, 'ring'], ERROR: ['#b3182f', 'ring'], NOT_APPLICABLE: [C.ink3, 'dash'],
};
const SHAPE = { octagon: 'M3 0.5h4L9.5 3v4L7 9.5H3L0.5 7V3Z', triangle: 'M5 0.8 9.6 9.2H0.4Z', diamond: 'M5 0.4 9.6 5 5 9.6 0.4 5Z', down: 'M0.6 2h8.8L5 9Z' };
function Mark({ of: k, size = 7 }: { of: string; size?: number }) {
  const [color, shape] = MARK[k]!, line = { stroke: color, strokeWidth: 1.8, fill: 'none' };
  return <Svg viewBox="0 0 10 10" width={size} height={size}>{shape === 'tick' ? <Path d="M1 5.4 4 8.4 9 1.8" {...line} /> : shape === 'cross' ? <Path d="M1.5 1.5 8.5 8.5M8.5 1.5 1.5 8.5" {...line} /> : shape === 'ring' ? <Circle cx={5} cy={5} r={3.8} {...line} strokeWidth={1.4} /> : shape === 'dash' ? <Path d="M1.5 5H8.5" {...line} /> : <Path d={SHAPE[shape]} fill={color} />}</Svg>;
}
const Logo = () => <Svg viewBox="0 0 32 32" width={22} height={22}><Path d="M11.5 7.5a4.5 4.5 0 0 1 9 0" stroke="#8d7cf5" strokeWidth={2} fill="none" /><Rect x={9} y={6.75} width={14} height={3} rx={1.5} fill="#8d7cf5" /><Rect x={6.5} y={10.75} width={19} height={15} rx={4.5} fill="#8d7cf5" /><Rect x={10} y={26.75} width={12} height={3} rx={1.5} fill="#8d7cf5" /><Path d="m12 15 8.5 1.25-5 5.25Z" stroke="#ffffff" strokeWidth={1.4} fill="none" /><Circle cx={12} cy={15} r={2} fill="#ffffff" /><Circle cx={20.5} cy={16.25} r={2} fill="#ffffff" /><Circle cx={15.5} cy={21.5} r={2} fill="#ffffff" /></Svg>;
function Ring({ label, value }: { label: string; value: number | null }) {
  const r = 44, a = (Math.min(value ?? 0, 99.99) / 100) * 2 * Math.PI, x = 52 + r * Math.sin(a), y = 52 - r * Math.cos(a);
  return <View style={{ alignItems: 'center', width: 120 }}>
    <View style={{ width: 104, height: 104 }}><Svg viewBox="0 0 104 104" width={104} height={104}><Circle cx={52} cy={52} r={r} stroke="#37324f" strokeWidth={9} fill="none" />{!!value && <Path d={`M52 8A${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${x} ${y}`} stroke="#a294ff" strokeWidth={9} fill="none" />}</Svg>
      <View style={{ position: 'absolute', top: value === null ? 44 : 31, left: 0, right: 0, alignItems: 'center' }}><Text style={{ fontSize: value === null ? 14 : 28, fontFamily: BOLD }}>{value ?? 'n/a'}</Text>{value !== null && <Text style={{ fontSize: 8, color: '#b9b5cc', marginTop: 2 }}>of 100</Text>}</View></View>
    <Text style={{ marginTop: 8, fontSize: 9 }}>{label}</Text></View>;
}
const SERIES = [{ key: 'security', label: 'Security', color: C.accent, dash: undefined }, { key: 'copilot', label: 'Copilot readiness', color: C.green, dash: '4 2' }] as const;
function Trend({ points }: Extract<Block, { type: 'trend' }>) {
  const W = 515, H = 120, L = 24, B = 16, t = points.map((p) => Date.parse(p.date)), from = t[0]!, span = Math.max(1, t.at(-1)! - from), last = points.at(-1)!;
  const x = (i: number) => L + ((t[i]! - from) / span) * (W - L - 10), y = (v: number) => 6 + (1 - v / 100) * (H - B - 6), day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return <View wrap={false}>
    <View style={{ flexDirection: 'row', gap: 16, marginBottom: 6 }}>{SERIES.map((q) => <View key={q.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Svg width={16} height={4} viewBox="0 0 16 4"><Line x1={0} y1={2} x2={16} y2={2} stroke={q.color} strokeWidth={2} strokeDasharray={q.dash} /></Svg><Text style={{ fontSize: 8, color: C.ink2 }}>{q.label}: {last[q.key] ?? 'n/a'}</Text></View>)}</View>
    <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      {[0, 50, 100].map((v) => <G key={v}><Line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke={C.line} strokeWidth={0.7} /><Text x={L - 5} y={y(v) + 2.5} textAnchor="end" style={{ fontSize: 7 }} fill={C.ink3}>{v}</Text></G>)}
      {SERIES.map((q) => { const at = points.flatMap((p, i) => (p[q.key] === null ? [] : [[x(i), y(p[q.key]!)] as const])); return <G key={q.key}><Polyline points={at.map((v) => v.join(',')).join(' ')} stroke={q.color} strokeWidth={1.8} strokeDasharray={q.dash} fill="none" />{at.map(([a, b], i) => <Circle key={i} cx={a} cy={b} r={2.2} fill={q.color} />)}</G>; })}
    </Svg>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingLeft: L, marginTop: -10 }}><Text style={{ fontSize: 7, color: C.ink3 }}>{day(points[0]!.date)}</Text><Text style={{ fontSize: 7, color: C.ink3 }}>{day(last.date)}</Text></View>
  </View>;
}
/** Effort is also low, medium or high, but it is not a severity. */
const MARKED = new Set(['Severity', 'Status', 'Result']);
function widths(cols: string[], rows: string[][]) {
  const w = cols.map((c, i) => { const seen = rows.slice(0, 80).map((r) => (LABEL[r[i]!] ?? r[i]!).length), long = Math.max(0, ...seen); if (rows.length && !long) return 42; /* An empty column is there to be written in. */ if (long === 10 && rows.every((r) => /^\d{4}-\d\d-\d\d$/.test(r[i]!))) return 19; /* A date never wraps, so it needs its room. */ return Math.min(long > 90 ? 70 : 42, Math.max(c.length + 4, long + (MARKED.has(c) ? 7 : 4), 6)); });
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => `${(x / sum) * 100}%`);
}
const Row = ({ cells, columns, w }: { cells: string[]; columns: string[]; w: string[] }) => <View style={s.tr} wrap={false}>{cells.map((c, k) => MARK[c] && MARKED.has(columns[k]!) ? <View key={k} style={[s.chip, { width: w[k] }]}><Mark of={c} /><Text style={{ color: MARK[c][0], fontFamily: BOLD }}>{LABEL[c]}</Text></View> : <Text key={k} style={[s.td, { width: w[k] }, k === 0 ? { fontFamily: BOLD } : {}]}>{safe(LABEL[c] ?? c)}</Text>)}</View>;
type TablePart = Extract<Block, { type: 'table' }> & { w?: string[] };
/**
 * The renderer lays out everything that is left again for every page it adds, so the time grows with the square of the length.
 * Long tables therefore continue in a new section, which starts on a new page. Short reports stay in one section.
 */
const SECTION = 300;
export function sections(blocks: Block[]): (Block | TablePart)[][] {
  const out: (Block | TablePart)[][] = [[]];
  let used = 0;
  for (const b of blocks) {
    if (b.type !== 'table') { out.at(-1)!.push(b); continue; }
    const w = widths(b.columns, b.rows);
    let from = 0;
    for (;;) {
      const room = Math.max(20, SECTION - used), left = b.rows.length - from, n = left > room + 20 ? room : left;
      out.at(-1)!.push({ ...b, rows: b.rows.slice(from, from + n), w });
      from += n; used += n;
      if (from >= b.rows.length) break;
      out.push([]); used = 0;
    }
  }
  return out;
}
function Table({ columns, rows, w = widths(columns, rows) }: TablePart) {
  if (!rows.length) return <Text style={{ paddingVertical: 5, color: C.ink3 }}>Nothing to list.</Text>;
  // A fixed row is drawn again on every page the table reaches.
  return <View><View style={[s.tr, s.head]} fixed>{columns.map((c, k) => <Text key={k} style={[s.td, s.th, { width: w[k] }]}>{c}</Text>)}</View>{rows.map((r, i) => <Row key={i} cells={r} columns={columns} w={w} />)}</View>;
}
function Content({ b }: { b: Block | TablePart }) {
  switch (b.type) {
    case 'heading': return <Text style={s.h} minPresenceAhead={70}>{safe(b.text)}</Text>;
    case 'text': return <Text style={{ marginVertical: 8, color: C.ink2 }}>{safe(b.text)}</Text>;
    case 'facts': return <View style={s.facts} wrap={false}>{b.items.map(([k, v]) => <View key={k} style={s.fact}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{MARK[k] && <Mark of={k} />}<Text style={s.factL}>{safe(LABEL[k] ?? k)}</Text></View><Text style={s.factV}>{safe(v)}</Text></View>)}</View>;
    case 'bars': return <View wrap={false}>{b.items.map((x) => <View key={x.label} style={s.bar}><Text style={{ width: 120 }}>{safe(x.label)}</Text><View style={s.track}>{!!x.value && <View style={[s.fill, { width: `${x.value}%` }]} />}</View><Text style={{ width: 62, textAlign: 'right', fontFamily: x.value === null ? 'Helvetica' : BOLD, color: x.value === null ? C.ink3 : C.ink }}>{x.value ?? 'Not assessed'}</Text></View>)}</View>;
    case 'trend': return <Trend {...b} />;
    case 'table': return <Table {...b} />;
  }
}
export async function renderPdf(r: ReportDocument): Promise<Buffer> {
  const parts = sections(r.blocks), last = parts.length - 1;
  const foot = <View style={s.foot} fixed><Text>{safe(`${r.title}, ${r.tenant}`)}</Text><Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} /></View>;
  const at = (d: string) => `${d.slice(0, 16).replace('T', ' ')} UTC`;
  return renderToBuffer(
    <Document title={`${r.title}, ${r.tenant}`} author={PRODUCT.name} language="en">
      {parts.map((blocks, part) => <Page key={part} size="A4" style={s.page}>
        {part === 0 && <><View style={s.hero}>
          <View style={{ flexGrow: 1, flexBasis: 0, paddingRight: 20 }}>
            <View style={s.brand}><Logo /><Text style={{ fontSize: 11, fontFamily: BOLD }}>{PRODUCT.name}</Text></View>
            <Text style={s.title}>{r.title}</Text><Text style={s.tenant}>{safe(r.tenant)}</Text><Text style={s.dates}>Assessed {at(r.assessedAt)}</Text><Text style={s.dates}>Generated {at(r.generatedAt)}</Text>
          </View>
          {r.headline && <Ring {...r.headline} />}
        </View>
        {r.demo && <Text style={s.demo}>Demo data. The organisation, people and findings are fictional.</Text>}
        {r.summary.length > 0 ? <View style={s.lead}><Text style={s.leadT}>In short</Text>{r.summary.map((x) => <Text key={x} style={s.leadLi}>{safe(x)}</Text>)}</View> : <View style={{ height: 16 }} />}</>}
        {blocks.map((b, i) => <Content key={i} b={b} />)}
        {part === last && <><Text style={s.h} minPresenceAhead={60}>Methodology</Text>{r.methodology.map((x) => <Text key={x} style={s.li}>{safe(x)}</Text>)}
        <Text style={s.h} minPresenceAhead={60}>Limitations</Text>{r.limitations.map((x) => <Text key={x} style={s.li}>{safe(x)}</Text>)}</>}
        {foot}
      </Page>)}
    </Document>,
  );
}
