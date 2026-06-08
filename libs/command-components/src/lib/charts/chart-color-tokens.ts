/**
 * Chart color tokens
 * =============================================================================
 * Phase 6.0 "Analytics Visualization Layer" — the one shared palette every new
 * chart wrapper (`<LineTrendChart>`, `<BarComparisonChart>`, `<DonutChart>`,
 * `<HealthGauge>`, `<HeatmapGrid>`) draws from, so a reviewer scanning across
 * five different chart shapes in one session sees the SAME color mean the SAME
 * thing everywhere — exactly the consistency `<StatusBadge>`'s `toneFor*`
 * helpers already establish for badges, generalized here to chart geometry.
 *
 * Deliberately references the SAME `--command-color-*` custom properties
 * `styles.css` defines at `:root` (never a hex literal of its own) — the
 * "dark-mode readiness even if dark mode is not yet implemented" requirement
 * this phase names verbatim is satisfied by construction: the moment a future
 * `[data-theme="dark"]` block redefines these properties, every chart these
 * tokens feed repaints with it, with zero changes to chart code. Recharts
 * accepts plain CSS color strings for `stroke`/`fill`/`fill: url(...)` — a
 * `var(--command-color-accent, #4458e6)` string is exactly that, so no
 * JS-side theme plumbing is needed at all.
 *
 * `ChartTone` restates `StatusBadgeTone` plus one addition, `'accent'` — the
 * neutral-but-branded register a chart series/category needs when it carries
 * no domain verdict of its own (e.g. "Transfers over time" has no tone; a
 * pool's resource-gap status does). Mirrors `InsightSeverity`'s identical
 * "the established vocabulary, plus the one slot this surface needs that it
 * doesn't have" posture.
 * =============================================================================
 */

export type ChartTone = 'accent' | 'neutral' | 'positive' | 'warning' | 'danger' | 'info';

/** One color per tone, expressed as the SAME `var(--command-color-*-text, #hex)` pairs every `*-page.css` sheet already writes by hand — never a literal a future palette change could miss. */
export const CHART_TONE_COLORS: Record<ChartTone, string> = {
  accent: 'var(--command-color-accent, #4458e6)',
  neutral: 'var(--command-color-muted, #5f6b7a)',
  positive: 'var(--command-color-positive-text, #1c8050)',
  warning: 'var(--command-color-warning-text, #97670e)',
  danger: 'var(--command-color-danger-text, #b3261e)',
  info: 'var(--command-color-info-text, #2d5aad)',
};

/** The matching soft background for each tone — used for chart-area fills, gauge track segments, and heatmap cell backgrounds where a full-strength stroke color would overpower the surface. */
export const CHART_TONE_BACKGROUNDS: Record<ChartTone, string> = {
  accent: 'var(--command-color-info-bg, #e9f0fd)',
  neutral: 'var(--command-color-neutral-bg, #eef0f5)',
  positive: 'var(--command-color-positive-bg, #e3f6ec)',
  warning: 'var(--command-color-warning-bg, #fdf2e0)',
  danger: 'var(--command-color-danger-bg, #fdedef)',
  info: 'var(--command-color-info-bg, #e9f0fd)',
};

/**
 * The default cycling palette for multi-series/multi-category charts whose
 * entries carry no domain tone of their own (e.g. per-pool comparison bars,
 * per-SBG trend lines) — five visually distinct hues drawn from tokens this
 * app already renders elsewhere (`--command-color-accent`, the two outer stops
 * of `--gradient-hero`, plus the positive/info text tones), so a multi-series
 * chart never invents a color the rest of the product doesn't already use.
 * Cycles via `chartPaletteColor(index)` once a data set outgrows five entries.
 */
export const CHART_PALETTE: readonly string[] = [
  'var(--command-color-accent, #4458e6)',
  '#6f5ce6' /* the middle stop of `--gradient-hero` — no standalone token exists for it, so it is named here, literally, the one deliberate exception this palette makes (see this file's header: "never a hex literal of its own" governs TONE colors, which map 1:1 onto theme-able `--command-color-*` properties; this is a fixed BRAND hue with no semantic tone behind it, the same role `--gradient-hero`'s own middle stop already plays) */,
  'var(--command-color-positive-text, #1c8050)',
  'var(--command-color-warning-text, #97670e)',
  'var(--command-color-info-text, #2d5aad)',
  'var(--command-color-danger-text, #b3261e)',
];

/** Cycles through `CHART_PALETTE` by index — the one helper every multi-entry chart uses to assign a stable, repeatable color to its Nth series/category, so re-renders never "shuffle" colors a reviewer has already learned to associate with a label. */
export function chartPaletteColor(index: number): string {
  return CHART_PALETTE[index % CHART_PALETTE.length];
}

/** Resolves an optional `ChartTone` to its stroke/fill color, falling back to the cycling palette by position when the entry carries no domain tone — the single mapping every chart wrapper below calls so "tone present → domain color; tone absent → stable palette color" reads identically everywhere. */
export function resolveChartColor(tone: ChartTone | undefined, index: number): string {
  return tone ? CHART_TONE_COLORS[tone] : chartPaletteColor(index);
}
