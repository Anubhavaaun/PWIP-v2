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
