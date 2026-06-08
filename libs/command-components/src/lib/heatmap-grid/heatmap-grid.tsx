import { EmptyState } from '../empty-state/empty-state';
import { CHART_TONE_BACKGROUNDS, CHART_TONE_COLORS, ChartTone } from '../charts/chart-color-tokens';
import './heatmap-grid.css';

export interface HeatmapAxisEntry {
  /** Stable key — matched against each cell's `rowId`/`columnId`; never displayed. */
  id: string;
  /** The row/column header label — e.g. a pool name, a ZIC code, a severity tier. */
  label: string;
}

export interface HeatmapCell {
  /** Must match one `HeatmapAxisEntry.id` in `rows`. Cells with no matching row (or column) are skipped — the grid renders only the intersections its axes declare, never a stray cell outside the declared shape. */
  rowId: string;
  /** Must match one `HeatmapAxisEntry.id` in `columns`. */
  columnId: string;
  /** The figure this cell represents — e.g. a shortage headcount, a pressure ratio, a count of critical pools. Rendered inside the cell, formatted by `valueFormatter`. */
  value: number;
  /** The severity register this cell's background draws from — pass the SAME `ChartTone` the underlying classification's `<StatusBadge>` would use (e.g. `toneForWorkforcePressure(level)` narrowed to a `ChartTone`), so "how worried should I be about this intersection" reads in the SAME color a reviewer already recognizes from badges and gauges elsewhere. Omit for a neutral/unclassified intersection — it renders in the calm `neutral` register, not a guessed severity. */
  tone?: ChartTone;
}

export interface HeatmapGridProps {
  /** The row axis — e.g. one entry per pool, per ZIC, per severity tier. "Workforce pressure maps" the spec names verbatim are naturally pool-by-tier grids; "Resource shortage maps" are naturally pool-by-resource-dimension grids — this component is deliberately axis-agnostic about which way round that runs. */
  rows: HeatmapAxisEntry[];
  /** The column axis. */
  columns: HeatmapAxisEntry[];
  /** The populated intersections — a SPARSE set; an `(row, column)` pair with no matching cell renders as an empty, neutral intersection (a genuinely absent reading, not a zero — the SAME `null`-vs-`0` honesty `TransferAgingEntry.daysSinceSubmission`'s header documents, generalized to a grid). */
  cells: HeatmapCell[];
  /** Pre-formats a cell's value for display — e.g. `(v) => \`${v}%\`` for a pressure ratio, `(v) => v.toLocaleString()` for a headcount. Defaults to the raw number, stringified. */
  valueFormatter?: (value: number) => string;
  /** Empty-state copy — shown when either axis is empty (a grid with no rows or no columns has nothing to intersect). */
  emptyTitle?: string;
  emptyDescription?: string;
}

const LEGEND_TONES: readonly { tone: ChartTone; label: string }[] = [
  { tone: 'positive', label: 'Healthy / balanced' },
  { tone: 'info', label: 'Watch' },
  { tone: 'warning', label: 'Elevated' },
  { tone: 'danger', label: 'Critical / severe' },
  { tone: 'neutral', label: 'No reading' },
];

function formatValue(value: number, formatter?: (value: number) => string): string {
  return formatter ? formatter(value) : value.toLocaleString();
}

/**
 * <HeatmapGrid>
 * =============================================================================
 * Phase 6.0 "Analytics Visualization Layer" chart wrapper — the spec's
 * **HeatmapGrid** ("Support: Severity visualization, Workforce pressure maps,
 * Resource shortage maps").
 *
 * The second deliberate non-Recharts wrapper in this family (alongside
 * `<HealthGauge>`) — Recharts has no grid/matrix-heatmap primitive either,
 * and the genuinely correct shape here is exactly what `<DataTable>` already
 * renders for everything else in this product: a labeled grid of cells, each
 * independently toned. A `<table>` of severity-colored `<td>`s, reusing the
 * SAME `CHART_TONE_*` palette every Recharts-backed sibling draws from, is
 * simpler, more accessible (real table semantics, screen-reader-navigable by
 * row/column), and more correct than coercing a scatter/treemap chart into a
 * matrix shape it was never designed to express. "Library-agnostic wrapper"
 * still holds — pages hand it plain `{ rows, columns, cells }`, and a future
 * swap to an actual charting heatmap primitive (should Recharts ever ship
 * one) is, again, a one-file change here.
 *
 * Cells are intentionally SPARSE — `cells` need not cover every `(row,
 * column)` intersection; missing pairs render as empty, neutral cells (an
 * honest "no reading here" representation, not a fabricated zero), the same
 * `null`-over-derived-`0` discipline `TransferAgingEntry.daysSinceSubmission`'s
 * header insists on for its own domain.
 * =============================================================================
 */
export function HeatmapGrid({ rows, columns, cells, valueFormatter, emptyTitle, emptyDescription }: HeatmapGridProps) {
  if (rows.length === 0 || columns.length === 0) {
    return (
      <EmptyState
        title={emptyTitle ?? 'No severity map available'}
        description={emptyDescription ?? 'There is nothing to map for the current selection yet.'}
      />
    );
  }

  const cellByKey = new Map<string, HeatmapCell>();
  for (const cell of cells) {
    cellByKey.set(`${cell.rowId}::${cell.columnId}`, cell);
  }

  return (
    <div className="command-heatmap-grid">
      <div className="command-heatmap-grid__scroll">
        <table className="command-heatmap-grid__table">
          <thead>
            <tr>
              <th className="command-heatmap-grid__corner" scope="col" />
              {columns.map((column) => (
                <th className="command-heatmap-grid__column-head" scope="col" key={column.id}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th className="command-heatmap-grid__row-head" scope="row">
                  {row.label}
                </th>
                {columns.map((column) => {
                  const cell = cellByKey.get(`${row.id}::${column.id}`);
                  const tone: ChartTone = cell?.tone ?? 'neutral';
                  const isPopulated = cell !== undefined;
                  const cellLabel = isPopulated
                    ? `${row.label} × ${column.label}: ${formatValue(cell.value, valueFormatter)}`
                    : `${row.label} × ${column.label}: no reading`;

                  return (
                    <td
                      className={isPopulated ? 'command-heatmap-grid__cell command-heatmap-grid__cell--interactive' : 'command-heatmap-grid__cell'}
                      key={column.id}
                      style={{
                        background: isPopulated ? CHART_TONE_BACKGROUNDS[tone] : 'var(--command-color-surface, #fff)',
                        color: isPopulated ? CHART_TONE_COLORS[tone] : 'var(--command-color-muted, #8a96a3)',
                      }}
                      // Restates the same tone the inline `var(--command-color-*)` pair above
                      // resolves to, as a plain attribute — the one place this severity
                      // classification is observable WITHOUT parsing computed CSS (jsdom's
                      // `cssstyle` cannot represent `var(...)` declarations at all, so a
                      // rendering test has nothing else to assert against; a real browser
                      // gets the identical color from the inline style either way). Doubles
                      // as a future CSS/automation hook — e.g. `[data-tone="danger"]`.
                      data-tone={isPopulated ? tone : 'neutral'}
                      tabIndex={isPopulated ? 0 : -1}
                      aria-label={cellLabel}
                      title={cellLabel}
                    >
                      {isPopulated && <span className="command-heatmap-grid__cell-value">{formatValue(cell.value, valueFormatter)}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="command-heatmap-grid__legend">
        {LEGEND_TONES.map(({ tone, label }) => (
          <li className="command-heatmap-grid__legend-item" key={tone}>
            <span
              className="command-heatmap-grid__legend-swatch"
              aria-hidden="true"
              style={{ background: tone === 'neutral' ? 'var(--command-color-surface, #fff)' : CHART_TONE_BACKGROUNDS[tone], borderColor: CHART_TONE_COLORS[tone] }}
            />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default HeatmapGrid;
