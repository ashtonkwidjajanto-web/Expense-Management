// A small Excel (.xlsx) writer: an .xlsx file is a zip of XML parts. Text is always
// written as text, so nothing typed into an expense can run as a formula.
import { strToU8, zipSync } from 'fflate';

export type CellStyle =
  | 'text' | 'wrap' | 'bold' | 'title' | 'muted' | 'header' | 'headerRight' | 'warn' | 'link'
  | 'int' | 'money' | 'moneyBold' | 'date' | 'datetime';

export interface Cell {
  /** `date` is YYYY-MM-DD; `datetime` is an ISO timestamp, shown in local time. */
  value: string | number | null;
  style?: CellStyle;
  link?: string;
}

export interface Sheet {
  name: string;
  widths: number[];
  rows: Cell[][];
  /** Row 1 holds column headings: keep it in view, repeat it in print, add filters. */
  table?: boolean;
}

const FONTS = [
  '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>',
  '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>',
  '<font><b/><sz val="16"/><name val="Calibri"/><family val="2"/></font>',
  '<font><sz val="10"/><color rgb="FF7D8884"/><name val="Calibri"/><family val="2"/></font>',
  '<font><b/><sz val="11"/><color rgb="FF8A5A00"/><name val="Calibri"/><family val="2"/></font>',
  '<font><u/><sz val="11"/><color rgb="FF1F5C4A"/><name val="Calibri"/><family val="2"/></font>',
];
const FILLS = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', '<fill><patternFill patternType="solid"><fgColor rgb="FFE6F0EC"/><bgColor indexed="64"/></patternFill></fill>'];
const FORMATS = { money: 164, date: 165, datetime: 166 };

/** [style, font, fill, number format, alignment]; the position is the style id. */
const STYLES: Array<[CellStyle, number, number, number, string]> = [
  ['text', 0, 0, 0, ''],
  ['wrap', 0, 0, 0, '<alignment vertical="top" wrapText="1"/>'],
  ['bold', 1, 0, 0, ''],
  ['title', 2, 0, 0, ''],
  ['muted', 3, 0, 0, ''],
  ['header', 1, 2, 0, '<alignment vertical="center" wrapText="1"/>'],
  ['headerRight', 1, 2, 0, '<alignment horizontal="right" vertical="center" wrapText="1"/>'],
  ['warn', 4, 0, 0, ''],
  ['link', 5, 0, 0, ''],
  ['int', 0, 0, 3, ''],
  ['money', 0, 0, FORMATS.money, ''],
  ['moneyBold', 1, 0, FORMATS.money, ''],
  ['date', 0, 0, FORMATS.date, '<alignment horizontal="left"/>'],
  ['datetime', 0, 0, FORMATS.datetime, '<alignment horizontal="left"/>'],
];
const STYLE_ID = Object.fromEntries(STYLES.map(([name], i) => [name, i])) as Record<CellStyle, number>;

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';

/** Escape text and drop characters XML doesn't allow, which would make Excel reject the file. */
function xml(text: string): string {
  return text
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Excel counts days from 1899-12-30. */
export function excelDate(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000 + 25_569;
}
export function excelDateTime(iso: string): number {
  const t = new Date(iso);
  return (t.getTime() - t.getTimezoneOffset() * 60_000) / 86_400_000 + 25_569;
}

function cellXml(cell: Cell, ref: string): string {
  const style = cell.style ?? 'text';
  const s = STYLE_ID[style];
  if (cell.value === null || cell.value === '') return s ? `<c r="${ref}" s="${s}"/>` : '';
  const number =
    typeof cell.value === 'number' ? cell.value
    : style === 'date' ? excelDate(cell.value)
    : style === 'datetime' ? excelDateTime(cell.value)
    : null;
  if (number !== null) {
    if (!Number.isFinite(number)) throw new Error('A value in the workbook is not a valid number.');
    return `<c r="${ref}" s="${s}"><v>${number}</v></c>`;
  }
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(cell.value as string)}</t></is></c>`;
}

function sheetParts(sheet: Sheet, first: boolean): { body: string; rels: string } {
  const links: string[] = [];
  const rows = sheet.rows
    .map((cells, r) => {
      const inner = cells.map((cell, c) => {
        const ref = `${columnName(c)}${r + 1}`;
        if (cell.link) links.push(`<hyperlink ref="${ref}" r:id="rId${links.length + 1}"/>|${cell.link}`);
        return cellXml(cell, ref);
      });
      return `<row r="${r + 1}">${inner.join('')}</row>`;
    })
    .join('');
  const last = `${columnName(Math.max(sheet.widths.length, 1) - 1)}${Math.max(sheet.rows.length, 1)}`;
  const freeze = sheet.table
    ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>'
    : '';
  const body =
    `${XML}<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}"/>` +
    `<sheetViews><sheetView ${sheet.table ? '' : 'showGridLines="0" '}${first ? 'tabSelected="1" ' : ''}workbookViewId="0">${freeze}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${rows}</sheetData>` +
    (sheet.table ? `<autoFilter ref="A1:${last}"/>` : '') +
    (links.length ? `<hyperlinks>${links.map((l) => l.split('|')[0]).join('')}</hyperlinks>` : '') +
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup fitToHeight="0" orientation="landscape"/></worksheet>';
  const rels =
    links.length === 0
      ? ''
      : `${XML}<Relationships xmlns="${PKG}/relationships">${links
          .map((l, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/hyperlink" Target="${xml(l.slice(l.indexOf('|') + 1))}" TargetMode="External"/>`)
          .join('')}</Relationships>`;
  return { body, rels };
}

export function toXlsx(sheets: Sheet[]): Uint8Array {
  const parts: Record<string, string> = {};
  const names = sheets.map((s) => xml(s.name));
  const quoted = (i: number) => `'${names[i].replace(/'/g, "''")}'`;

  parts['[Content_Types].xml'] =
    `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
    '</Types>';
  parts['_rels/.rels'] = `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const defined = sheets.flatMap((s, i) =>
    s.table
      ? [
          `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${quoted(i)}!$A$1:$${columnName(s.widths.length - 1)}$${s.rows.length}</definedName>`,
          `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${quoted(i)}!$1:$1</definedName>`,
        ]
      : [],
  );
  parts['xl/workbook.xml'] =
    `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView xWindow="240" yWindow="15" windowWidth="24000" windowHeight="12000"/></bookViews>` +
    `<sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>` +
    (defined.length ? `<definedNames>${defined.join('')}</definedNames>` : '') +
    '</workbook>';
  parts['xl/_rels/workbook.xml.rels'] =
    `${XML}<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}` +
    `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`;
  parts['xl/styles.xml'] =
    `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="3"><numFmt numFmtId="${FORMATS.money}" formatCode="#,##0.00;[Red]\\-#,##0.00"/><numFmt numFmtId="${FORMATS.date}" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="${FORMATS.datetime}" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts>` +
    `<fonts count="${FONTS.length}">${FONTS.join('')}</fonts><fills count="${FILLS.length}">${FILLS.join('')}</fills>` +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${STYLES.length}">${STYLES.map(([, font, fill, format, align]) => `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1">${align}</xf>`).join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  sheets.forEach((sheet, i) => {
    const { body, rels } = sheetParts(sheet, i === 0);
    parts[`xl/worksheets/sheet${i + 1}.xml`] = body;
    if (rels) parts[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = rels;
  });
  return zipSync(Object.fromEntries(Object.entries(parts).map(([path, text]) => [path, strToU8(text)])), { level: 6 });
}
