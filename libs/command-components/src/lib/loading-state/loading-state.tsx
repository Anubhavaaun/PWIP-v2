import './loading-state.css';

export interface LoadingStateProps {
  /** Human-readable description of what is loading — e.g. "Loading organization tree…". Defaults to a generic message so every call site works without one, but a specific label reads far better in a UI with several concurrent async regions. */
  label?: string;
}

/**
 * <LoadingState>
 * =============================================================================
 * The shared **loading** presentation primitive every async region of the
 * Phase 1.4 UI renders while its data is in flight — pages built on the
 * Organization Query APIs (tree, pool capacity, project staffing, employee
 * utilization, utilization summary) and the dashboard's summary cards alike.
 *
 * Deliberately tiny and presentation-only: it owns no fetch lifecycle of its
 * own (that stays with the calling component/hook — see `useOrganizationQuery`
 * and `AuditTimeline`'s established "own your own loading/error/data state"
 * convention). Centralizing just the *rendering* of "loading" here is what
 * lets every page in this phase look and read identically while that state is
 * active, without duplicating markup five times over.
 * =============================================================================
 */
export function LoadingState({ label = 'Loading…' }: LoadingStateProps) {
  return (
    <div className="command-loading-state" role="status" aria-live="polite">
      <span className="command-loading-state__spinner" aria-hidden="true" />
      <span className="command-loading-state__label">{label}</span>
    </div>
  );
}

export default LoadingState;
