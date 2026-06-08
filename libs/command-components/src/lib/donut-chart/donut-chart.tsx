import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip, TooltipProps } from 'recharts';
import { EmptyState } from '../empty-state/empty-state';
import { CHART_TONE_COLORS, ChartTone, resolveChartColor } from '../charts/chart-color-tokens';
import './donut-chart.css';
import '../line-trend-chart/line-trend-chart.css';

export interface DonutChartSlice {
  /** Stable key — React list key; never displayed. */
  id: string;
  /** The slice label — e.g. a status word, a pool name. Rendered in the legend and tooltip. */
  label: string;
  /** The slice's share — any non-negative number; the chart computes percentages itself (`value / total`). Zero-value slices are kept (not filtered) so a status census with a genuinely empty bucket still shows that bucket exists at `0%` — the SAME "`0` is a genuine count, never a missing key" posture `ResourceGapSummary.statusCounts`'s own header documents. */
  value: number;
  /** Optional domain tone — pass the SAME `ChartTone` this slice's `<StatusBadge>` would use (e.g. `toneForResourceGapStatus`/`toneForTransferStatus` narrowed to a `ChartTone`) so the slice's color matches every other rendering of that status — "Status distributions" the spec names verbatim depend on exactly this consistency. Omit for tone-less breakdowns; the chart then assigns a stable palette color by position. */
  tone?: ChartTone;
}

export interface DonutChartProps {
  /** The slices making up the whole — "Status distributions, Percentage breakdowns" the spec names verbatim. */
  data: DonutChartSlice[];
  /** Pixel height (and figure width) of the ring — the legend sits beside it and reflows below on narrow viewports. */
  height?: number;
  /** Pre-formats a slice's raw value for the legend and tooltip (the percentage is always shown alongside it, computed by this component). Defaults to the raw number, stringified. */
  valueFormatter?: (value: number) => string;
  /** Overrides the centered overlay's headline figure — defaults to the total of all slice values, formatted with `valueFormatter`. Pass an explicit string for a different center read (e.g. a status word, a health verdict) when the total itself is not the most meaningful center figure for this particular breakdown. */
  centerValue?: string;
  /** The small caption beneath the centered headline figure — e.g. "Total pools", "Transfers". Defaults to `"Total"`. */
  centerLabel?: string;
  /** Empty-state copy — shown in place of the figure when `data` is empty OR every slice's value is zero (a ring with nothing in it reads as a rendering bug, not "zero of zero"; the honest read is "nothing to break down yet"). */
  emptyTitle?: string;
  emptyDescription?: string;
}

const DEFAULT_HEIGHT = 220;

function formatValue(value: number, formatter?: (value: number) => string): string {
  return formatter ? formatter(value) : value.toLocaleString();
}

function formatShare(value: number, total: number): string {
  if (total <= 0) return '0%';
  return `${Math.round((value / total) * 100)}%`;
}

/** Reuses the SAME `command-chart-tooltip` card shape every Phase 6.0 chart renders (see `<LineTrendChart>`'s `ChartTooltip` header) — including, here, the slice's computed share, since "what fraction of the whole is this" is the donut's entire reason for existing. */
function SliceTooltip({ active, payload, formatter, total }: TooltipProps<number, string> & { formatter?: (value: number) => string; total: number }) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  const datum = entry.payload as { id: string; label: string; value: number; fill: string };

  return (
    <div className="command-chart-tooltip" role="status">
      <p className="command-chart-tooltip__heading">{datum.label}</p>
      <div className="command-chart-tooltip__row">
        <span className="command-chart-tooltip__swatch" aria-hidden="true" style={{ background: datum.fill }} />
        <span className="command-chart-tooltip__value">{formatValue(datum.value, formatter)}</span>
        <span>({formatShare(datum.value, total)})</span>
      </div>
    </div>
  );
}

/**
 * <DonutChart>
 * =============================================================================
 * Phase 6.0 "Analytics Visualization Layer" chart wrapper — the spec's
 * **DonutChart** ("Support: Status distributions, Percentage breakdowns. Use
 * for: Project status distribution, Transfer status distribution, Workforce
 * allocation distribution").
 *
 * Same library-agnostic-shell posture every sibling chart wrapper documents —
 * pages hand it plain `{ id, label, value, tone? }` slices; this is the only
 * file that imports `recharts`'s `<Pie>`. Renders a hollow ring (`innerRadius`
 * set, the literal "donut" the spec names — a full pie reads as "the whole",
 * a donut as "a breakdown OF something", and every use case here is the
 * latter) with a centered overlay carrying the headline total, plus a legend
 * column listing each slice's value AND its computed percentage share — the
 * "Percentage breakdowns" requirement made literal, not left for a reviewer
 * to eyeball off ring geometry.
 *
 * Renders an `<EmptyState>` when there is nothing to break down — including
 * the "every slice is present but all are zero" case (`total === 0`), which a
 * raw ring would render as a meaningless full-circle single color.
 * =============================================================================
 */
export function DonutChart({ data, height = DEFAULT_HEIGHT, valueFormatter, centerValue, centerLabel = 'Total', emptyTitle, emptyDescription }: DonutChartProps) {
  const total = data.reduce((sum, slice) => sum + slice.value, 0);

  if (data.length === 0 || total <= 0) {
    return (
      <EmptyState
        title={emptyTitle ?? 'No distribution data available'}
        description={emptyDescription ?? 'There is nothing to break down for the current selection yet.'}
      />
    );
  }

  const rows = data.map((slice, index) => ({ ...slice, fill: resolveChartColor(slice.tone, index) }));
  const resolvedCenterValue = centerValue ?? formatValue(total, valueFormatter);

  return (
    <div className="command-donut-chart">
      <div className="command-donut-chart__layout">
        <div className="command-donut-chart__figure" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={rows}
                dataKey="value"
                nameKey="label"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={rows.length > 1 ? 2 : 0}
                stroke="var(--command-color-surface, #fff)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {rows.map((row) => (
                  <Cell key={row.id} fill={row.fill} />
                ))}
              </Pie>
              <Tooltip content={<SliceTooltip formatter={valueFormatter} total={total} />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="command-donut-chart__center" aria-hidden="true">
            <span className="command-donut-chart__center-value">{resolvedCenterValue}</span>
            <span className="command-donut-chart__center-label">{centerLabel}</span>
          </div>
        </div>
        <ul className="command-donut-chart__legend">
          {rows.map((row) => (
            <li className="command-donut-chart__legend-item" key={row.id}>
              <span className="command-donut-chart__legend-swatch" aria-hidden="true" style={{ background: row.fill ?? CHART_TONE_COLORS.accent }} />
              <span className="command-donut-chart__legend-label">{row.label}</span>
              <span className="command-donut-chart__legend-value">{formatValue(row.value, valueFormatter)}</span>
              <span className="command-donut-chart__legend-share">{formatShare(row.value, total)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default DonutChart;
