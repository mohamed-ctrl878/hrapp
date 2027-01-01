import writeExcelFile, { type Row } from 'write-excel-file/node';
import { labels } from './labels.js';
import { type Cell, type ColumnType, type Lang, type Report, totalsOf } from './types.js';

const FORMAT: Partial<Record<ColumnType, string>> = { date: 'yyyy-mm-dd', money: '#,##0.00', minutes: '[h]:mm', percent: '0.0%', number: '#,##0.##' };

/** Real dates and numbers, so the file can be sorted and added up. */
export const toExcel = (report: Report, lang: Lang): Promise<Buffer> => {
  const t = labels(lang);
  const align = lang === 'ar' ? ('right' as const) : ('left' as const);
  const cell = (value: Cell | undefined, type: ColumnType, extra: object = {}) => {
    if (value === null || value === undefined || value === '') return { value: '', type: String, ...extra };
    if (type === 'text') return { value: String(value), type: String, align, ...extra };
    if (type === 'date') return { value: new Date(`${value}T00:00:00Z`), type: Date, format: FORMAT.date!, align, ...extra };
    const n = type === 'minutes' ? Number(value) / 1440 : type === 'percent' ? Number(value) / 100 : Number(value);
    return { value: n, type: Number, format: FORMAT[type]!, ...extra };
  };
  const totals = totalsOf(report);
  const rows: Row[] = [
    [{ value: report.title, type: String, fontWeight: 'bold', fontSize: 14, align }],
    [{ value: report.subtitle, type: String, align }],
    report.columns.map((c) => ({ value: c.label, type: String, fontWeight: 'bold' as const, backgroundColor: '#E1EFEC', align, wrap: true })),
    ...report.rows.map((r) => report.columns.map((c) => cell(r[c.key], c.type))),
    ...(totals ? [report.columns.map((c, i) => (i === 0 ? cell(t.total, 'text', { fontWeight: 'bold' }) : cell(totals[c.key], c.type, { fontWeight: 'bold' })))] : []),
  ] as Row[];
  return writeExcelFile(rows, {
    sheet: report.title.slice(0, 31), rightToLeft: lang === 'ar', stickyRowsCount: 3, orientation: 'landscape',
    columns: report.columns.map((c) => ({ width: Math.max(10, Math.round(c.width * 1.6)) })),
  }).toBuffer();
};
