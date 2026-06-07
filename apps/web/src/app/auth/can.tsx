import { ReactElement } from 'react';
import { usePermissions } from './permission-context';

export interface CanProps {
  /** A single permission code, or several — see `mode` for how multiple codes are combined. */
  permission: string | string[];
  /**
   * How multiple `permission` codes are combined:
   *  - 'all' (default) — every listed code must be granted
   *  - 'any'           — at least one listed code must be granted
   * Mirrors `usePermissions`/`PermissionResolutionService.userHasPermissions`/
   * `@RequirePermissions(...)` — one semantic, enforced identically on both
   * the frontend (rendering) and backend (authorization).
   */
  mode?: 'all' | 'any';
  /** Rendered when the requirement is satisfied. */
  children: ReactElement;
  /** Rendered when it is not — e.g. an upsell, an explanatory message, or `null` (the default) to render nothing at all. */
  fallback?: ReactElement | null;
}

/**
 * <Can>
 * =============================================================================
 * The **Permission-based Rendering** primitive named in the Phase 0.3 spec —
 * declaratively shows or hides UI based on the current user's effective
 * permission set:
 *
 *   <Can permission="project.update">
 *     <EditProjectButton />
 *   </Can>
 *
 *   <Can permission={['transfer.approve', 'transfer.reject']} mode="any" fallback={<ReadOnlyNotice />}>
 *     <TransferDecisionPanel />
 *   </Can>
 *
 * This is a *rendering* convenience, not a security boundary — the backend's
 * `PermissionsGuard` is the actual enforcement point (hiding a button does
 * not stop a direct API call). `<Can>` exists purely to keep the UI honest
 * about what the current user can actually do, using the exact same
 * permission codes and combination semantics (`'all' | 'any'`) the backend
 * evaluates — both sides resolve through `PermissionResolutionService`, so
 * what `<Can>` shows and what the API allows can never drift apart.
 *
 * Note the prop name deliberately mirrors `@RequirePermissions(...)` — a
 * `<Can permission="project.update">` on the frontend and a
 * `@RequirePermissions('project.update')` on the matching backend route are
 * meant to be read as the same authorization statement, expressed in the two
 * places it needs to be honoured.
 * =============================================================================
 */
export function Can({ permission, mode = 'all', children, fallback = null }: CanProps): ReactElement | null {
  const codes = Array.isArray(permission) ? permission : [permission];
  const allowed = usePermissions(codes, mode);

  return allowed ? children : fallback;
}
