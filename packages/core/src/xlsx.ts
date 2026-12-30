import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export interface SheetColumn { title: string; width: number; hidden?: boolean; choices?: string[]; /** Title and text when something else is typed. */ error?: [string, string]; input?: boolean }
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const letter = (i: number): string => (i < 26 ? '' : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
/** Text that is safe in an XML file, without the characters XML cannot hold. */
export const xmlText = (s: string) => s.slice(0, 32_000).replace(/[\uD800-\uDFFF]/gu, '\uFFFD').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A workbook with one sheet. Every cell is stored as text, so nothing in it can run as a formula. */
export function writeSheet(name: string, columns: SheetColumn[], rows: string[][]): Uint8Array {
  const cell = (v: string, c: number, r: number, style: number) => (v || style ? `<c r="${letter(c)}${r}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(v)}</t></is></c>` : ''), last = rows.length + 1, end = letter(columns.length - 1);
  const lists = columns.flatMap((c, i) => (c.choices && rows.length ? [`<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="${xmlText(c.error?.[0] ?? 'Not a valid answer')}" error="${xmlText(c.error?.[1] ?? `Choose ${c.choices.join(' or ')}.`)}" sqref="${letter(i)}2:${letter(i)}${last}"><formula1>"${xmlText(c.choices.join(','))}"</formula1></dataValidation>`] : []));
  const sheet = `${HEAD}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"${c.hidden ? ' hidden="1"' : ''}/>`).join('')}</cols><sheetData><row r="1">${columns.map((c, i) => cell(c.title, i, 1, 1)).join('')}</row>${rows.map((r, y) => `<row r="${y + 2}">${columns.map((c, x) => cell(r[x] ?? '', x, y + 2, c.input ? 2 : 0)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${end}${last}"/>${lists.length ? `<dataValidations count="${lists.length}">${lists.join('')}</dataValidations>` : ''}</worksheet>`;
  const styles = `${HEAD}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF7D6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD9D9D9"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFill="1" applyBorder="1"/></cellXfs></styleSheet>`;
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="${xmlText(name.replace(/[\\/?*:[\]]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles, 'xl/worksheets/sheet1.xml': sheet,
  }).map(([k, v]) => [k, strToU8(v)])));
}

const MAX_PART = 50_000_000, PART = /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/;
const plain = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, h, d, n) => { if (n) return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[(n as string).toLowerCase()]!; const c = h ? parseInt(h, 16) : Number(d); return c <= 0x10ffff ? String.fromCodePoint(c) : ''; });
const texts = (xml: string) => plain([...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\//g)].map((m) => m[1]).join(''));
/** Reads the text of the first sheet that holds all the wanted columns. null when the file is not such a workbook. */
export function readSheet(file: Uint8Array, wanted: string[]): Record<string, string>[] | null {
  let parts: Record<string, Uint8Array>;
  try { parts = unzipSync(file, { filter: (f) => PART.test(f.name) && f.originalSize <= MAX_PART }); } catch { return null; }
  const shared = parts['xl/sharedStrings.xml'] ? [...strFromU8(parts['xl/sharedStrings.xml']).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]!)) : [];
  for (const name of Object.keys(parts).filter((n) => n.startsWith('xl/worksheets/')).sort()) {
    const rows = new Map<number, Map<string, string>>();
    for (const [, attrs, body = ''] of strFromU8(parts[name]!).matchAll(/<(?:\w+:)?c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const at = /\br="([A-Z]+)(\d+)"/.exec(attrs!), type = /\bt="(\w+)"/.exec(attrs!)?.[1]; if (!at) continue;
      const v = /<(?:\w+:)?v(?:\s[^>]*)?>([^<]*)</.exec(body)?.[1] ?? '', value = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? texts(body) : plain(v), row = rows.get(Number(at[2])) ?? new Map<string, string>();
      row.set(at[1]!, value); rows.set(Number(at[2]), row);
    }
    // The heading does not have to be the first row, since people add a line above it.
    const sorted = [...rows].sort((a, b) => a[0] - b[0]).map((x) => x[1]), top = sorted.slice(0, 20).findIndex((r) => { const v = new Set([...r.values()].map((x) => x.trim().normalize())); return wanted.every((w) => v.has(w)); });
    if (top >= 0) { const head = [...sorted[top]!].map(([c, t]) => [c, t.trim().normalize()] as const); return sorted.slice(top + 1).map((r) => Object.fromEntries(head.map(([c, t]) => [t, (r.get(c) ?? '').trim()]))); }
  }
  return null;
}
