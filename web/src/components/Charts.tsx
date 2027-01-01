import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, formatPercent } from '../lib/format';

export interface ChartRow { id: string; label: string; value: number | null; tip: string }

/** A chart with its title, and the same numbers as a table. */
export const ChartCard = ({ title, chart, table }: { title: string; chart: ReactNode; table: ReactNode }) => {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section className="card chart-card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {chart}
      <details className="chart-table"><summary>{t('dashboard.table')}</summary>{table}</details>
    </section>
  );
};

/** One measure compared across groups. The tooltip opens on hover and on keyboard focus. */
export const BarList = ({ rows }: { rows: ChartRow[] }) => {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.id} tabIndex={0} aria-label={`${r.label}: ${r.tip}`}>
          <span className="bar-label" title={r.label}>{r.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${((r.value ?? 0) / max) * 100}%` }} /><span className="bar-value">{formatNumber(r.value)}</span></span>
          <span className="tip" aria-hidden>{r.tip}</span>
        </li>
      ))}
    </ul>
  );
};

/** Percentages over time, always on a full 0–100 scale. A day with no value leaves a gap. */
export const PercentColumns = ({ rows }: { rows: ChartRow[] }) => {
  const last = rows.filter((r) => r.value !== null).at(-1);
  return (
    <div className="columns">
      <div className="columns-axis" aria-hidden>{[100, 50, 0].map((v) => <span key={v}>{formatPercent(v)}</span>)}</div>
      <ul>
        {rows.map((r, i) => (
          <li key={r.id} tabIndex={0} aria-label={`${r.label}: ${r.tip}`}>
            <span className="column-plot">
              {r === last && <span className="column-value" style={{ bottom: `${r.value}%` }}>{formatPercent(r.value)}</span>}
              {r.value !== null && <span className="column-fill" style={{ height: `${r.value}%` }} />}
            </span>
            <span className={`column-label ${(rows.length - 1 - i) % 2 ? 'column-label-minor' : ''}`}>{r.label}</span>
            <span className="tip" aria-hidden>{r.tip}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
