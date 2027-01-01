import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import PDFDocument from 'pdfkit';
import { labels } from './labels.js';
import { directionOf, type Run, scriptRuns, visualRuns, wrapText } from './text.js';
import { type Cell, type ColumnType, type Lang, type Report, totalsOf } from './types.js';

const FONTS = join(dirname(createRequire(import.meta.url).resolve('@fontsource/cairo/package.json')), 'files');
const COLORS = { ink: '#17211f', muted: '#5d6b68', line: '#dde3e0', brand: '#0f5c56', head: '#e1efec', stripe: '#f7f9f8' };
const MARGIN = 32;

type Align = 'start' | 'end' | 'center';
interface TextOptions { size?: number; bold?: boolean; color?: string; align?: Align; direction?: 'rtl' | 'ltr' }

const number = (v: number, digits: number, max = digits) => new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: max }).format(v);
export const formatCell = (v: Cell | undefined, type: ColumnType): string => {
  if (v === null || v === undefined || v === '') return '—';
  if (type === 'money') return number(Number(v), 2);
  if (type === 'number') return number(Number(v), 0, 2);
  if (type === 'percent') return `${number(Number(v), 0, 1)}%`;
  if (type === 'minutes') return Number(v) ? `${Math.floor(Number(v) / 60)}:${String(Number(v) % 60).padStart(2, '0')}` : '—';
  return String(v);
};

/** A page with a drawing helper that handles both languages. Positions count from the reading side. */
const openPage = (lang: Lang, layout: 'landscape' | 'portrait', title: string) => {
  const doc = new PDFDocument({ size: 'A4', layout, margin: MARGIN, bufferPages: true, info: { Title: title, Creator: 'HRMS' } });
  for (const [name, script, weight] of [['ar', 'arabic', 400], ['ar-b', 'arabic', 700], ['en', 'latin', 400], ['en-b', 'latin', 700]] as const) {
    doc.registerFont(name, join(FONTS, `cairo-${script}-${weight}-normal.woff`));
  }
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const finished = new Promise<Buffer>((resolve, reject) => doc.on('end', () => resolve(Buffer.concat(chunks))).on('error', reject));
  const rtl = lang === 'ar';
  const width = doc.page.width - MARGIN * 2;
  /** Converts a box given from the reading side into a left edge on paper. */
  const left = (x: number, w: number) => MARGIN + (rtl ? width - x - w : x);

  // Shaping is the slow part, and reports repeat the same words on every row.
  const widths = new Map<string, number>();
  const widthOf = (word: string, font: string, size: number) => {
    const key = `${font}|${size}|${word}`;
    const known = widths.get(key);
    if (known !== undefined) return known;
    const w = doc.font(font).fontSize(size).widthOfString(word);
    widths.set(key, w);
    return w;
  };
  const page = rtl ? ('rtl' as const) : ('ltr' as const);
  const ordered = new Map<string, Run[]>();
  const runsOf = (s: string, direction: 'rtl' | 'ltr') => {
    const key = `${direction}|${s}`;
    const runs = ordered.get(key) ?? visualRuns(s, direction);
    ordered.set(key, runs);
    return runs;
  };
  const fontFor = (arabic: boolean, bold = false) => `${arabic ? 'ar' : 'en'}${bold ? '-b' : ''}`;
  const pieces = (s: string, { size = 9, bold, direction = directionOf(s, page) }: TextOptions) =>
    runsOf(s, direction).map((r) => {
      const font = fontFor(r.arabic, bold);
      return { text: r.text, font, width: widthOf(r.text, font, size) };
    });
  const measure = (s: string, { size = 9, bold }: TextOptions = {}) => scriptRuns(s).reduce((n, r) => n + widthOf(r.text, fontFor(r.arabic, bold), size), 0);
  const text = (s: string, x: number, y: number, w: number, o: TextOptions = {}) => {
    const parts = pieces(s, o);
    const used = parts.reduce((n, p) => n + p.width, 0);
    const align = o.align ?? 'start';
    const toRight = align === 'center' ? (w - used) / 2 : (align === 'start') === rtl ? w - used : 0;
    let at = left(x, w) + toRight;
    doc.fillColor(o.color ?? COLORS.ink).fontSize(o.size ?? 9);
    for (const p of parts) {
      if (p.text === ' ') {
        at += p.width;
        continue;
      }
      // Both font files share one baseline, so mixed text lines up.
      doc.font(p.font).text(p.text, at, y, { lineBreak: false });
      at += p.width;
    }
  };
  const box = (x: number, y: number, w: number, h: number, color: string) => doc.rect(left(x, w), y, w, h).fill(color);

  const finish = () => {
    const t = labels(lang);
    const { start, count } = doc.bufferedPageRange();
    const printed = new Date().toISOString().slice(0, 10);
    for (let i = 0; i < count; i++) {
      doc.switchToPage(start + i);
      // Text below the bottom margin would otherwise start a new page.
      doc.page.margins.bottom = 0;
      const y = doc.page.height - MARGIN + 6;
      text(`${t.printed} ${printed}`, 0, y, width / 2, { size: 8, color: COLORS.muted });
      text(`${t.page} ${i + 1} ${t.of} ${count}`, width / 2, y, width / 2, { size: 8, color: COLORS.muted, align: 'end' });
    }
    doc.end();
    return finished;
  };
  return { doc, width, page, bottom: doc.page.height - MARGIN - 8, text, measure, box, finish };
};

const PAD = 4, LINE = 13;
const NUMERIC: ColumnType[] = ['number', 'money', 'minutes', 'percent'];

export const toPdf = async (report: Report, lang: Lang): Promise<Buffer> => {
  const t = labels(lang);
  const p = openPage(lang, 'landscape', report.title);
  const unit = p.width / report.columns.reduce((n, c) => n + c.width, 0);
  let x = 0;
  const columns = report.columns.map((c) => {
    const placed = { ...c, x, w: c.width * unit, align: (NUMERIC.includes(c.type) ? 'end' : 'start') as Align };
    x += placed.w;
    return placed;
  });
  let y = MARGIN;
  const drawRow = (cells: string[], o: TextOptions & { fill?: string } = {}) => {
    const lines = columns.map((c, i) => wrapText(cells[i]!, c.w - PAD * 2, 3, (s) => p.measure(s, o)));
    const height = Math.max(1, ...lines.map((l) => l.length)) * LINE + PAD * 1.5;
    if (y + height > p.bottom) {
      p.doc.addPage();
      y = MARGIN;
      if (cells !== head) drawHead();
    }
    if (o.fill) p.box(0, y, p.width, height, o.fill);
    columns.forEach((c, i) => lines[i]!.forEach((l, n) => p.text(l, c.x + PAD, y + 2 + n * LINE, c.w - PAD * 2, { ...o, align: c.align, direction: directionOf(cells[i]!, p.page) })));
    y += height;
    p.box(0, y - 0.5, p.width, 0.5, COLORS.line);
  };
  const head = columns.map((c) => c.label);
  const drawHead = () => drawRow(head, { bold: true, fill: COLORS.head });

  p.text(report.title, 0, y, p.width * 0.7, { size: 16, bold: true, color: COLORS.brand });
  p.text(t.company, p.width * 0.7, y + 6, p.width * 0.3, { color: COLORS.muted, align: 'end' });
  y += 30;
  p.text(report.subtitle, 0, y, p.width, { color: COLORS.muted });
  y += 22;
  drawHead();
  if (!report.rows.length) p.text(t.none, 0, y + 20, p.width, { align: 'center', color: COLORS.muted });
  for (const [i, row] of report.rows.entries()) {
    drawRow(columns.map((c) => formatCell(row[c.key], c.type)), i % 2 ? { fill: COLORS.stripe } : {});
    // Lets other requests through during a long report.
    if (i % 25 === 24) await new Promise((r) => setImmediate(r));
  }
  const totals = totalsOf(report);
  if (totals) drawRow(columns.map((c, i) => (i === 0 ? t.total : c.total ? formatCell(totals[c.key], c.type) : '')), { bold: true, fill: COLORS.head });
  return p.finish();
};

export interface PayslipDocument {
  title: string;
  facts: [string, string][];
  earnings: [string, number][];
  deductions: [string, number][];
  totals: { earnings: number; deductions: number; net: number; shortfall: number };
  /** Shown when the month is not locked. */
  draft: boolean;
}

export const payslipPdf = (slip: PayslipDocument, lang: Lang): Promise<Buffer> => {
  const t = labels(lang);
  const p = openPage(lang, 'portrait', slip.title);
  const money = (n: number) => formatCell(n, 'money');
  let y = MARGIN;
  p.text(slip.title, 0, y, p.width * 0.7, { size: 18, bold: true, color: COLORS.brand });
  p.text(slip.draft ? t.draft : t.company, p.width * 0.7, y + 8, p.width * 0.3, { color: COLORS.muted, align: 'end' });
  y += 42;
  slip.facts.forEach(([label, value], i) => {
    const x = (i % 2) * (p.width / 2);
    p.text(label, x, y, 70, { size: 10, color: COLORS.muted });
    p.text(wrapText(value, p.width / 2 - 80, 1, (s) => p.measure(s, { size: 10, bold: true }))[0] ?? '—', x + 70, y, p.width / 2 - 80, { size: 10, bold: true });
    if (i % 2) y += 20;
  });
  y += slip.facts.length % 2 ? 34 : 14;

  const gap = 16, half = (p.width - gap) / 2;
  const list = (x: number, title: string, lines: [string, number][], total: number) => {
    let at = y;
    const row = (label: string, amount: string, o: TextOptions & { fill?: string } = {}) => {
      const wrapped = wrapText(label, half - 100, 3, (s) => p.measure(s, { size: 10, ...o }));
      const height = wrapped.length * 15 + 8;
      if (o.fill) p.box(x, at, half, height, o.fill);
      wrapped.forEach((l, n) => p.text(l, x + 8, at + 3 + n * 15, half - 100, { size: 10, ...o, direction: directionOf(label, p.page) }));
      p.text(amount, x + half - 92, at + 3, 84, { size: 10, ...o, align: 'end' });
      at += height;
      p.box(x, at - 0.5, half, 0.5, COLORS.line);
    };
    row(title, t.amount, { bold: true, fill: COLORS.head });
    for (const [label, amount] of lines) row(label, money(amount));
    row(t.total, money(total), { bold: true });
    return at;
  };
  y = Math.max(list(0, t.earnings, slip.earnings, slip.totals.earnings), list(half + gap, t.deductions, slip.deductions, slip.totals.deductions)) + 20;
  p.box(0, y, p.width, 40, COLORS.brand);
  p.text(t.net, 14, y + 8, p.width / 2, { size: 14, bold: true, color: '#fff' });
  p.text(money(slip.totals.net), p.width / 2, y + 8, p.width / 2 - 14, { size: 14, bold: true, color: '#fff', align: 'end' });
  if (slip.totals.shortfall > 0) p.text(`${t.shortfall}: ${money(slip.totals.shortfall)}`, 0, y + 50, p.width, { color: COLORS.muted });
  return p.finish();
};
