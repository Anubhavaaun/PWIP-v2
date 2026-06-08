/**
 * @pwip/command-components
 * =============================================================================
 * Reusable presentation primitives shared across PWIP's command/intelligence
 * surfaces — first populated in Phase 1.4 ("Dashboard Foundation & UI Shell")
 * to back the Organization Query visualization pages and dashboard, but
 * deliberately domain-agnostic: nothing here knows about SBGs, pools, or
 * allocations. Each component takes plain, pre-shaped data/labels and renders
 * one well-defined slice of UI — the domain wiring (what data, which API,
 * what it means) lives in `apps/web`'s page components.
 * =============================================================================
 */

export * from './lib/loading-state/loading-state';
export * from './lib/empty-state/empty-state';
export * from './lib/error-state/error-state';
export * from './lib/status-badge/status-badge';
export * from './lib/summary-card/summary-card';
export * from './lib/data-table/data-table';

// --- Phase 5.3 "UI/UX Modernization & Product Polish" — design-system additions ---
// Five new shared presentation primitives, one per surface the spec names: an
// executive-register headline metric, a directional-change badge, a
// closed-vocabulary health visual, an escalation entry, and a fuller narrative
// observation card. Each composes the primitives above (`<StatusBadge>`,
// `<TrendBadge>`) rather than re-deriving tone/severity vocabularies — see
// each component's own header for the full "why this one, and how it relates
// to its siblings" rationale.
export * from './lib/trend-badge/trend-badge';
export * from './lib/health-indicator/health-indicator';
export * from './lib/alert-card/alert-card';
export * from './lib/insight-card/insight-card';
export * from './lib/executive-kpi-card/executive-kpi-card';

// --- Phase 6.0 "Analytics Visualization Layer" — chart wrapper additions ---
// Six reusable chart primitives, the spec's named "Visualization Components to
// create": five thin Recharts wrappers (`LineTrendChart`, `BarComparisonChart`,
// `DonutChart`) plus two deliberate non-Recharts exceptions (`HealthGauge`,
// `HeatmapGrid` — see each component's own header for its documented
// "genuine architectural conflict"), and the shared `AnalyticsSection` layout
// shell every one of them renders inside on every touched surface. All six
// draw their colors exclusively from `chart-color-tokens.ts`'s
// `var(--command-color-*)` strings — the same tokens every primitive above
// already keys off — so "dark-mode readiness" and "match the design system"
// both hold by construction, with zero per-chart theme plumbing.
export * from './lib/charts/chart-color-tokens';
export * from './lib/analytics-section/analytics-section';
export * from './lib/line-trend-chart/line-trend-chart';
export * from './lib/bar-comparison-chart/bar-comparison-chart';
export * from './lib/donut-chart/donut-chart';
export * from './lib/health-gauge/health-gauge';
export * from './lib/heatmap-grid/heatmap-grid';
