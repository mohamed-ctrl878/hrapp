export type Lang = 'ar' | 'en';
export type ColumnType = 'text' | 'date' | 'number' | 'money' | 'minutes' | 'percent';
export type Cell = string | number | null;

export interface ReportColumn {
  key: string;
  label: string;
  type: ColumnType;
  /** Share of the page width in a PDF. */
  width: number;
  /** Adds the column up in a last row. */
  total?: boolean;
}

/** A finished report. Dates are YYYY-MM-DD; the formats turn them into what suits them. */
export interface Report {
  title: string;
  /** The period and filters, so a printed copy explains itself. */
  subtitle: string;
  columns: ReportColumn[];
  rows: Record<string, Cell>[];
}

export const totalsOf = (report: Report): Record<string, number> | null => {
  const columns = report.columns.filter((c) => c.total);
  if (!columns.length || !report.rows.length) return null;
  // Whole cents, so long columns do not collect rounding errors.
  return Object.fromEntries(columns.map((c) => [c.key, report.rows.reduce((n, r) => n + Math.round(Number(r[c.key] ?? 0) * 100), 0) / 100]));
};
