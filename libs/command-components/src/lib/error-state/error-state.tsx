import './error-state.css';

export interface ErrorStateProps {
  /** What went wrong, in plain language — e.g. "Unable to load pool capacity right now." Mirrors the tone `AuditTimeline` already established for its own inline error message. */
  message: string;
  /** Optional retry affordance — when provided, renders a "Try again" button that invokes it. Omit for errors that genuinely can't be retried (e.g. a 403 the user can't resolve by reloading). */
  onRetry?: () => void;
}

/**
 * <ErrorState>
 * =============================================================================
 * The shared **error** presentation primitive every async region of the
 * Phase 1.4 UI renders when its data fetch fails — the third leg of the
 * loading / empty / error triad every Organization Query page needs per the
 * spec's "Loading states / Empty states / Error states" requirement.
 *
 * Deliberately renders `role="alert"` (assertive, unlike `<LoadingState>`'s
 * `role="status"`) — a failed fetch is exactly the kind of state-change a
 * screen-reader user needs to be told about immediately, not merely informed
 * of on request. `onRetry` is optional and additive: most of this phase's
 * pages are simple GETs with no side effects, so "try again" is almost always
 * a safe, useful affordance to offer — but the prop stays optional for the
 * cases where it genuinely isn't (e.g. an authorization failure no amount of
 * retrying will fix).
 * =============================================================================
 */
export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="command-error-state" role="alert">
      <p className="command-error-state__message">{message}</p>
      {onRetry && (
        <button type="button" className="command-error-state__retry" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export default ErrorState;
