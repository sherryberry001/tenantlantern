import 'server-only';
import { PRODUCT, type ReportDocument } from '@guardian/core';
import { Document, Font, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer';
import { Fragment } from 'react';

Font.registerHyphenationCallback((word) => [word]);
/* No lineHeight here. The renderer multiplies it again for every page it adds, and long reports then fail. */
const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 52, paddingHorizontal: 40, fontSize: 9, fontFamily: 'Helvetica', color: '#141821' },
  brand: { fontSize: 9, color: '#5b46d6', fontFamily: 'Helvetica-Bold', marginBottom: 6 }, title: { fontSize: 20, fontFamily: 'Helvetica-Bold', marginBottom: 4 }, sub: { color: '#4b5363', marginBottom: 14 },
  demo: { backgroundColor: '#eeebfd', padding: 6, marginBottom: 12, borderRadius: 3 }, h: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginTop: 14, marginBottom: 6 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, fact: { width: '23.5%', borderWidth: 0.7, borderColor: '#cbd0db', borderRadius: 3, padding: 7 }, factL: { color: '#4b5363', fontSize: 8 }, factV: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: '#e2e5ec', paddingVertical: 4 }, th: { fontFamily: 'Helvetica-Bold', color: '#4b5363', fontSize: 8 }, td: { paddingRight: 6, fontSize: 8 },
  foot: { position: 'absolute', bottom: 24, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', color: '#626b7d', fontSize: 7.5 }, li: { marginBottom: 5 },
});
/** The built-in PDF fonts cover Latin-1. Other characters are replaced so that they never vanish silently. */
const safe = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\u0009\u000A\u0020-\u007E\u00A0-\u00FF]/g, '?');
const LABEL: Record<string, string> = { PASS: 'Pass', FAIL: 'Fail', WARNING: 'Warning', UNKNOWN: 'Unknown', ERROR: 'Error', NOT_APPLICABLE: 'Not applicable', critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
function widths(cols: string[], rows: string[][]) {
  const w = cols.map((c, i) => Math.min(46, Math.max(c.length, 6, ...rows.slice(0, 80).map((r) => r[i]!.length)) + 4));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => `${(x / sum) * 100}%`);
}
export async function renderPdf(r: ReportDocument): Promise<Buffer> {
  return renderToBuffer(
    <Document title={`${r.title}, ${r.tenant}`} author={PRODUCT.name} language="en">
      <Page size="A4" style={s.page}>
        <Text style={s.brand}>{PRODUCT.name}</Text>
        <Text style={s.title}>{r.title}</Text>
        <Text style={s.sub}>{safe(`${r.tenant}. Assessed ${r.assessedAt.slice(0, 16).replace('T', ' ')} UTC. Generated ${r.generatedAt.slice(0, 16).replace('T', ' ')} UTC.`)}</Text>
        {r.demo && <Text style={s.demo}>Demo data. The organisation, people and findings are fictional.</Text>}
        {r.blocks.map((b, i) => {
          if (b.type === 'heading') return <Text key={i} style={s.h} minPresenceAhead={60}>{safe(b.text)}</Text>;
          if (b.type === 'text') return <Text key={i} style={{ marginVertical: 5 }}>{safe(b.text)}</Text>;
          if (b.type === 'facts') return <View key={i} style={s.facts}>{b.items.map(([k, v]) => <View key={k} style={s.fact} wrap={false}><Text style={s.factL}>{safe(LABEL[k] ?? k)}</Text><Text style={s.factV}>{safe(v)}</Text></View>)}</View>;
          const w = widths(b.columns, b.rows);
          return <Fragment key={i}><View style={s.tr} minPresenceAhead={30}>{b.columns.map((c, k) => <Text key={k} style={[s.td, s.th, { width: w[k] }]}>{c}</Text>)}</View>
            {b.rows.length ? b.rows.map((row, j) => <View key={j} style={s.tr} wrap={false}>{row.map((c, k) => <Text key={k} style={[s.td, { width: w[k] }]}>{safe(LABEL[c] ?? c)}</Text>)}</View>) : <Text style={{ paddingVertical: 5, color: '#626b7d' }}>Nothing to list.</Text>}</Fragment>;
        })}
        <Text style={s.h} minPresenceAhead={60}>Methodology</Text>{r.methodology.map((x) => <Text key={x} style={s.li}>{safe(x)}</Text>)}
        <Text style={s.h} minPresenceAhead={60}>Limitations</Text>{r.limitations.map((x) => <Text key={x} style={s.li}>{safe(x)}</Text>)}
        <View style={s.foot} fixed><Text>{safe(`${r.title}, ${r.tenant}`)}</Text><Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} /></View>
      </Page>
    </Document>,
  );
}
