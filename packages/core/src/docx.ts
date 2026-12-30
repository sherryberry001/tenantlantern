import { strToU8, zipSync } from 'fflate';
import { PRODUCT } from './product';
import type { ReportDocument } from './reports';
import { xmlText as esc } from './xlsx';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** Width of the text on an A4 page, in twentieths of a point. */
const WIDTH = 9638;
const SAY: Record<string, string> = { PASS: 'Pass', FAIL: 'Fail', WARNING: 'Warning', UNKNOWN: 'Unknown', ERROR: 'Error', NOT_APPLICABLE: 'Not applicable' }, LEVEL = new Set(['critical', 'high', 'medium', 'low']);
const run = (t: string) => `<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const p = (t: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${t ? run(t) : ''}</w:p>`;

/** Wide columns for long texts, and never so narrow that a short word breaks. */
function widths(columns: string[], rows: string[][]): number[] {
  const w = columns.map((c, i) => Math.min(48, Math.max(c.length + 3, 9, ...rows.slice(0, 100).map((r) => (r[i] ?? '').length + 2)))), sum = w.reduce((a, b) => a + b, 0), out = w.map((x) => Math.floor((x / sum) * WIDTH));
  out[out.length - 1]! += WIDTH - out.reduce((a, b) => a + b, 0); return out;
}
function table(columns: string[], rows: string[][]): string {
  if (!rows.length) return p('Nothing to list.');
  // An empty column is there to be written in, so it gets half the page.
  const w = columns.length === 2 && rows.every((r) => !r[1]) ? [WIDTH / 2, WIDTH / 2] : widths(columns, rows);
  const cell = (t: string, i: number, style: string, fill = '') => `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${fill}</w:tcPr>${p(t, style)}</w:tc>`;
  return `<w:tbl><w:tblPr><w:tblStyle w:val="Lantern"/><w:tblW w:w="${WIDTH}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0020" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${w.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${columns.map((c, i) => cell(c, i, 'TableHead', '<w:shd w:val="clear" w:color="auto" w:fill="F0EEFB"/>')).join('')}</w:tr>${rows.map((r) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${columns.map((c, i) => { const v = r[i] ?? ''; return cell(SAY[v] ?? (LEVEL.has(v) ? v[0]!.toUpperCase() + v.slice(1) : v), i, 'TableText'); }).join('')}</w:tr>`).join('')}</w:tbl>${p('', 'After')}`;
}
const style = (id: string, name: string, ppr: string, rpr: string, based = 'Normal') => `<w:style w:type="paragraph" w:customStyle="${name === id ? 1 : 0}" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based}"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
const STYLES = `${HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>${
  style('Title', 'Title', '<w:spacing w:before="0" w:after="60"/>', '<w:b/><w:color w:val="141821"/><w:sz w:val="48"/>')}${style('Subtitle', 'Subtitle', '<w:spacing w:after="60"/>', '<w:color w:val="4B5363"/><w:sz w:val="24"/>')}${style('Heading1', 'heading 1', '<w:keepNext/><w:keepLines/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/>', '<w:b/><w:color w:val="5B46D6"/><w:sz w:val="28"/>')}${style('ListBullet', 'List Bullet', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="60"/><w:ind w:left="360" w:hanging="360"/>', '')}${style('TableText', 'TableText', '<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="18"/>')}${style('TableHead', 'TableHead', '<w:keepNext/>', '<w:b/>', 'TableText')}${style('After', 'After', '<w:spacing w:after="0" w:line="120" w:lineRule="exact"/>', '<w:sz w:val="8"/>')}${style('Footer', 'footer', '<w:tabs><w:tab w:val="right" w:pos="9638"/></w:tabs><w:spacing w:after="0"/>', '<w:color w:val="626B7D"/><w:sz w:val="16"/>')
}<w:style w:type="table" w:customStyle="1" w:styleId="Lantern"><w:name w:val="Lantern"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${['top', 'bottom', 'insideH'].map((x) => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="D5D8E0"/>`).join('')}</w:tblBorders></w:tblPr></w:style></w:styles>`;

/** The same report as the page and the PDF, as a Word file that people can write in. */
export function reportToDocx(r: ReportDocument): Uint8Array {
  const when = (x: string) => `${x.slice(0, 16).replace('T', ' ')} UTC`, body: string[] = [p(r.title, 'Title'), p(r.tenant, 'Subtitle'), p(`Assessed ${when(r.assessedAt)}. Generated ${when(r.generatedAt)}.`)];
  if (r.demo) body.push(p('Demo data. The organisation, people and findings are fictional.'));
  if (r.headline) body.push(p(`${r.headline.label}: ${r.headline.value === null ? 'not available' : `${r.headline.value} of 100`}`));
  if (r.summary.length) body.push(p('In short', 'Heading1'), ...r.summary.map((x) => p(x)));
  for (const b of r.blocks) {
    if (b.type === 'heading') body.push(p(b.text, 'Heading1'));
    else if (b.type === 'text') body.push(p(b.text));
    else if (b.type === 'facts') body.push(table(['What', 'Value'], b.items.map(([k, v]) => [k, v])));
    else if (b.type === 'bars') body.push(table(['Area', 'Score of 100'], b.items.map((x) => [x.label, x.value === null ? 'Not assessed' : String(x.value)])));
    else if (b.type === 'trend') body.push(table(['Date', 'Security', 'Copilot readiness', 'Coverage'], b.points.map((x) => [x.date.slice(0, 10), String(x.security ?? 'Not assessed'), String(x.copilot ?? 'Not assessed'), `${x.coverage}%`])));
    else body.push(table(b.columns, b.rows));
  }
  body.push(p('Methodology', 'Heading1'), ...r.methodology.map((x) => p(x, 'ListBullet')), p('Limitations', 'Heading1'), ...r.limitations.map((x) => p(x, 'ListBullet')));
  const page = (code: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`, type = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${type}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${type}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${type}.numbering+xml"/><Override PartName="/word/footer1.xml" ContentType="${type}.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${HEAD}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(`${r.title}, ${r.tenant}`)}</dc:title><dc:creator>${esc(PRODUCT.name)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${r.generatedAt.slice(0, 19)}Z</dcterms:created></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="${R}/footer" Target="footer1.xml"/></Relationships>`,
    'word/styles.xml': STYLES,
    'word/numbering.xml': `${HEAD}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    'word/footer1.xml': `${HEAD}<w:ftr xmlns:w="${W}"><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr>${run(`${r.title}, ${r.tenant}`)}<w:r><w:tab/></w:r>${page('PAGE')}${run(' / ')}${page('NUMPAGES')}</w:p></w:ftr>`,
    'word/document.xml': `${HEAD}<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${body.join('')}<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  }).map(([k, v]) => [k, strToU8(v)])));
}
