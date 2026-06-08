import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, TooltipProps, XAxis, YAxis } from 'recharts';
import { EmptyState } from '../empty-state/empty-state';
import { CHART_TONE_COLORS, ChartTone, resolveChartColor } from '../charts/chart-color-tokens';
import './bar-comparison-chart.css';
import '../line-trend-chart/line-trend-chart.css';

export interface BarComparisonEntry {
  /** Stable key — React list key; never displayed. */
  id: string;
  /** The category label — e.g. a pool name, a project code, a status word. Rendered along the category axis and in the tooltip heading. */
  label: string;
  /** The compared figure for this category. Negative values are supported (Recharts renders them on the opposite side of the zero baseline) — useful for signed comparisons like `rg-gap-figure`'s shortage/surplus read. */
  value: number;
  /** Optional domain tone — pass the SAME `ChartTone` this category's `<StatusBadge>` would use (e.g. `toneForResourceGapStatus(status)` narrowed to a `ChartTone`) so the bar's color matches every other rendering of that verdict. Omit for tone-less comparisons; the chart then assigns a stable palette color by position. */
  tone?: ChartTone;
}

export interface BarComparisonChartProps {
  /** The categories being compared — "Category comparisons" the spec names verbatim. */
  data: BarComparisonEntry[];
  /** `'vertical'` (the default) draws upright columns, categories along the x-axis — the natural read for a handful of categories. `'horizontal'` draws sideways bars, categories along the y-axis — the better read once labels run long or the category count climbs (mirrors `<DataTable>`'s own "this shape reads better past N rows" judgment calls). Both the spec names verbatim ("Horizontal and vertical layouts"). */
  layout?: 'horizontal' | 'vertical';
  /** Pixel height of the plotted figure — width always fills the container. */
  height?: number;
  /** Pre-formats a compared value for the value-axis ticks and tooltip — e.g. `(v) => \`${v} pts\`` for capacity points, `(v) => \`${v}%\`` for a percentage. Defaults to the raw number, stringified. */
  valueFormatter?: (value: number) => string;
  /** Empty-state copy — shown in place of the figure when `data` is empty. */
  emptyTitle?: string;
  emptyDescription?: string;
}

const DEFAULT_HEIGHT = 240;

function formatValue(value: number | string | undefined, formatter?: (value: number) => string): string {
  if (value === undefined || value === null) return '—';
  const numeric = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(numeric)) return String(value);
  return formatter ? formatter(numeric) : numeric.toLocaleString();
}

/** Reuses the SAME `command-chart-tooltip` card shape `<LineTrendChart>` renders (see that component's `line-trend-chart.css` import above) — one tooltip register across every Phase 6.0 chart, not a per-chart reinvention. */
function ComparisonTooltip({ active, payload, formatter }: TooltipProps<number, string> & { formatter?: (value: number) => string }) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  const fill = (entry.payload as { fill?: string } | undefined)?.fill ?? CHART_TONE_COLORS.accent;

  return (
    <div className="command-chart-tooltip" role="status">
      <p className="command-chart-tooltip__heading">{(entry.payload as { label?: string } | undefined)?.label ?? entry.name}</p>
      <div className="command-chart-tooltip__row">
        <span className="command-chart-tooltip__swatch" aria-hidden="true" style={{ background: fill }} />
        <span className="command-chart-tooltip__value">{formatValue(entry.value as number | undefined, formatter)}</span>
      </div>
    </div>
  );
}

/**
 * <BarComparisonChart>
 * =============================================================================
 * Phase 6.0 "Analytics Visualization Layer" chart wrapper — the spec's
 * **BarComparisonChart** ("Support: Category comparisons, Horizontal and
 * vertical layouts. Use for: Pool comparisons, Resource gap comparisons,
 * Project comparisons").
 *
 * Same library-agnostic-shell posture `<LineTrendChart>`'s header documents:
 * pages hand it plain `{ id, label, value, tone? }` entries; this is the only
 * file in the product that imports `recharts`'s `<BarChart>`. `layout` is the
 * one structural choice the spec calls out by name — Recharts expresses it as
 * a single `layout` prop plus swapped axis types, which this wrapper hides
 * behind one readable enum so a caller never has to know that.
 *
 * Each bar is colored individually via per-`<Cell>` fills (`resolveChartColor`
 * — domain tone when the entry carries one, a stable cycling palette color
 * by position otherwise) — the SAME "domain verdict wins, palette is the
 * fallback" rule `<LineTrendChart>` and `<DonutChart>` both apply, so a
 * reviewer who has learned "danger-red means critical shortage" from a badge
 * sees the identical color here.
 * =============================================================================
 */
export function BarComparisonChart({ data, layout = 'vertical', height = DEFAULT_HEIGHT, valueFormatter, emptyTitle, emptyDescription }: BarComparisonChartProps) {
  if (data.length === 0) {
    return (
      <EmptyState
        title={emptyTitle ?? 'No comparison data available'}
        description={emptyDescription ?? 'There is nothing to compare for the current selection yet.'}
      />
    );
  }

  const rows = data.map((entry, index) => ({ ...entry, fill: resolveChartColor(entry.tone, index) }));
  const isHorizontal = layout === 'horizontal';
  const tickFormatter = (value: number) => formatValue(value, valueFormatter);

  return (
    <div className="command-bar-comparison-chart">
      <div className="command-bar-comparison-chart__figure" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout={isHorizontal ? 'vertical' : 'horizontal'}
            margin={{ top: 8, right: 16, bottom: 0, left: isHorizontal ? 8 : -16 }}
            barCategoryGap="28%"
          >
            <CartesianGrid stroke="var(--command-color-border, #e3e8ee)" strokeDasharray="3 5" horizontal={!isHorizontal} vertical={isHorizontal} />
            {isHorizontal ? (
              <>
                <XAxis type="number" tick={{ fill: 'var(--command-color-muted, #5f6b7a)', fontSize: 12 }} tickLine={false} axisLine={false} tickFormatter={tickFormatter} />
                <YAxis
                  type="category"
                  dataKey="label"
                  tick={{ fill: 'var(--command-color-muted, #5f6b7a)', fontSize: 12 }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--command-color-border, #e3e8ee)' }}
                  width={120}
                />
              </>
            ) : (
              <>
                <XAxis dataKey="label" type="category" tick={{ fill: 'var(--command-color-muted, #5f6b7a)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--command-color-border, #e3e8ee)' }} interval={0} />
                <YAxis type="number" tick={{ fill: 'var(--command-color-muted, #5f6b7a)', fontSize: 12 }} tickLine={false} axisLine={false} width={48} tickFormatter={tickFormatter} />
              </>
            )}
            <Tooltip content={<ComparisonTooltip formatter={valueFormatter} />} cursor={{ fill: 'var(--command-color-neutral-bg, #eef1f4)' }} />
            <Bar dataKey="value" radius={isHorizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]} maxBarSize={48} isAnimationActive={false}>
              {rows.map((row) => (
                <Cell key={row.id} fill={row.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default BarComparisonChart;
