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
