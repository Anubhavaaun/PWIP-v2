import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, TooltipProps, XAxis, YAxis } from 'recharts';
import { EmptyState } from '../empty-state/empty-state';
import { CHART_TONE_COLORS, ChartTone, resolveChartColor } from '../charts/chart-color-tokens';
import './line-trend-chart.css';

export interface LineTrendPoint {
  /** The horizontal-axis position — a period label (`"2026-W18"`, `"Apr"`, `"Q2"`) or a numeric ordinal. Caller-formatted, the SAME "caller formats, component presents" contract `<SummaryCard>`'s `value` documents — this component has no opinion on calendar granularity. */
  x: string | number;
  /** The plotted figure for this point on this series — `null`/`undefined` renders as a gap (Recharts' `connectNulls` default is `false`), the honest "no reading for this period" representation rather than a misleading `0`. */
  y: number | null | undefined;
}

export interface LineTrendSeries {
  /** Stable key — used for the Recharts `dataKey` and React list key; never displayed. */
  id: string;
  /** The legend / tooltip label — e.g. "Organization", "Pool Alpha", "Approved". */
  label: string;
  /** Optional domain tone — when the series carries a verdict of its own (e.g. a status-keyed trend), pass the SAME `ChartTone` its `<StatusBadge>` would use so the line's color matches every other rendering of that status. Omit for tone-less series (e.g. "Utilization" has no status); the chart then assigns a stable palette color by position — see `chart-color-tokens.ts`. */
  tone?: ChartTone;
  /** The series' points, in x-axis order. An empty array is valid — the series simply contributes no line. */
  points: LineTrendPoint[];
}

export interface LineTrendChartProps {
  /** One or more series to plot on a shared x-axis — "Multiple series" the spec names verbatim. A single-entry array renders a single trend line. */
  series: LineTrendSeries[];
  /** Pixel height of the plotted figure — width always fills the container (`<ResponsiveContainer width="100%">`), the same "Maintain responsiveness" contract every Phase 6.0 surface must honor. */
  height?: number;
  /** Pre-formats a plotted value for the y-axis ticks and tooltip rows — e.g. `(v) => \`${v}%\`` for a percentage series, `(v) => v.toLocaleString()` for a headcount. Defaults to the raw number, stringified. */
  valueFormatter?: (value: number) => string;
  /** Empty-state copy — shown in place of the figure when every series has zero points (the "Empty states" the spec names verbatim; a chart with no data is a normal, expected condition, the SAME posture `<EmptyState>`'s own header documents for collections, not an error). */
  emptyTitle?: string;
  emptyDescription?: string;
}

const DEFAULT_HEIGHT = 240;

/** Recharts plots one flat row per x-position, each series contributing its own keyed column — this reshapes the caller's per-series point arrays into that row-oriented form once, up front, so the render path stays a single declarative `<LineChart data={rows}>`. Series that simply have no reading for a given x contribute `undefined` for that key — Recharts renders that as a gap, never a misleading zero. */
function mergeSeriesIntoRows(series: LineTrendSeries[]): Array<Record<string, string | number | null | undefined>> {
  const order: Array<string | number> = [];
  const seen = new Set<string | number>();
  for (const s of series) {
    for (const point of s.points) {
      if (!seen.has(point.x)) {
        seen.add(point.x);
        order.push(point.x);
      }
    }
  }

  return order.map((x) => {
    const row: Record<string, string | number | null | undefined> = { x };
    for (const s of series) {
      const match = s.points.find((point) => point.x === x);
      row[s.id] = match ? match.y : undefined;
    }
    return row;
  });
}

function formatValue(value: number | string | undefined, formatter?: (value: number) => string): string {
  if (value === undefined || value === null) return '—';
  const numeric = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(numeric)) return String(value);
  return formatter ? formatter(numeric) : numeric.toLocaleString();
}

/** A `<command-chart-tooltip>`-shaped replacement for Recharts' default tooltip — so a hover popover reads as a small card in THIS app's register (rounded surface, `--shadow-md`, `--command-color-*` text tones) rather than Recharts' unstyled default box. Mirrors `<SummaryCard>`'s "caller formats, component presents" split: this renders the shape, `valueFormatter` supplies the words. */
function ChartTooltip({ active, payload, label, formatter, colorById }: TooltipProps<number, string> & { formatter?: (value: number) => string; colorById: Map<string, string> }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="command-chart-tooltip" role="status">
      <p className="command-chart-tooltip__heading">{label}</p>
      {payload.map((entry) => (
        <div className="command-chart-tooltip__row" key={entry.dataKey ?? entry.name}>
          <span
            className="command-chart-tooltip__swatch"
            aria-hidden="true"
            style={{ background: colorById.get(String(entry.dataKey)) ?? CHART_TONE_COLORS.accent }}
          />
          <span>{entry.name}:</span>
          <span className="command-chart-tooltip__value">{formatValue(entry.value as number | undefined, formatter)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * <LineTrendChart>
 * =============================================================================
 * Phase 6.0 "Analytics Visualization Layer" chart wrapper — the spec's
 * **LineTrendChart** ("Support: Time series, Multiple series, Tooltips, Empty
 * states. Use for: Transfers over time, Workforce trends, Utilization
 * trends").
 *
 * A thin, library-agnostic shell around Recharts' `<LineChart>` — exactly the
 * "create chart wrappers so future library replacement is possible; do not
 * scatter chart-library usage throughout pages" requirement the spec states
 * verbatim. Every page that needs a trend line imports THIS component and
 * hands it plain `{ id, label, tone?, points: [{ x, y }] }` data — no page
 * ever imports `recharts` directly, so swapping the underlying library later
 * is a one-file change, here, not an N-page migration.
 *
 * Renders an `<EmptyState>` (not an empty figure) when every series is
 * pointless — the SAME "a collection with nothing in it is a normal, expected
 * state, not an error" posture `<EmptyState>`'s own header documents,
 * generalized from tables to charts.
 * =============================================================================
 */
export function LineTrendChart({ series, height = DEFAULT_HEIGHT, valueFormatter, emptyTitle, emptyDescription }: LineTrendChartProps) {
  const hasData = series.some((s) => s.points.length > 0);

  if (!hasData) {
    return (
      <EmptyState
        title={emptyTitle ?? 'No trend data available'}
        description={emptyDescription ?? 'There is nothing to plot for the current selection yet.'}
      />
    );
  }

  const rows = mergeSeriesIntoRows(series);
  const colorById = new Map<string, string>(series.map((s, index) => [s.id, resolveChartColor(s.tone, index)]));

  return (
    <div className="command-line-trend-chart">
      {series.length > 1 && (
        <ul className="command-line-trend-chart__legend">
          {series.map((s) => (
            <li className="command-line-trend-chart__legend-item" key={s.id}>
              <span className="command-line-trend-chart__legend-swatch" aria-hidden="true" style={{ background: colorById.get(s.id) }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="command-line-trend-chart__figure" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
            <CartesianGrid stroke="var(--command-color-border, #e3e8ee)" strokeDasharray="3 5" vertical={false} />
            <XAxis dataKey="x" tick={{ fill: 'var(--command-color-muted, #5f6b7a)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--command-color-border, #e3e8ee)' }} />
            <YAxis
              tick={{ fill: 'var(--command-color-muted, #5f6b7a)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={48}
              tickFormatter={(value: number) => formatValue(value, valueFormatter)}
            />
            <Tooltip content={<ChartTooltip formatter={valueFormatter} colorById={colorById} />} cursor={{ stroke: 'var(--command-color-border, #d8dee6)' }} />
            {series.map((s, index) => (
              <Line
                key={s.id}
                type="monotone"
                dataKey={s.id}
                name={s.label}
                stroke={colorById.get(s.id)}
                strokeWidth={2}
                dot={{ r: 3, strokeWidth: 0, fill: colorById.get(s.id) }}
                activeDot={{ r: 5 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default LineTrendChart;
