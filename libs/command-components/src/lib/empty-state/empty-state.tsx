import { ReactNode } from 'react';
import './empty-state.css';

export interface EmptyStateProps {
  /** What's missing — e.g. "No projects found", "No employees in this pool". Kept short; phrase it as a noun, not a sentence (the description carries the explanation). */
  title: string;
  /** Optional longer explanation of *why* there's nothing here, or what to do about it — e.g. "No active allocations match the current filters." */
  description?: string;
  /** Optional action affordance — e.g. a "Clear filters" button — rendered below the description. */
  action?: ReactNode;
}

/**
 * <EmptyState>
 * =============================================================================
 * The shared **empty** presentation primitive — what every Organization Query
 * page (and the dashboard's summary tiles) renders when its data resolved
 * successfully but the resulting collection is empty: a pool with no
 * employees, a project with no current allocations, a filter that matches
 * nothing.
 *
 * This is a deliberately distinct state from `<ErrorState>` — "the request
 * succeeded and there is genuinely nothing to show" is a normal, expected
 * condition (the Phase 1.3 service layer's own header makes this point about
 * its compute methods: "a pool/project with no current allocations is a
 * normal, expected state, not an error"), not a failure. Conflating the two
 * would train users to read "nothing here" as "something's broken."
 * =============================================================================
 */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="command-empty-state" role="status">
      <p className="command-empty-state__title">{title}</p>
      {description && <p className="command-empty-state__description">{description}</p>}
      {action && <div className="command-empty-state__action">{action}</div>}
    </div>
  );
}

export default EmptyState;
