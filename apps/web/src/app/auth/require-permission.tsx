import { ReactElement } from 'react';
import { Navigate } from 'react-router-dom';
import { usePermissions } from './permission-context';

export interface RequirePermissionProps {
  /** A single permission code, or several — combined per `mode`, identical semantics to `<Can>`/`usePermissions`. */
  permission: string | string[];
  mode?: 'all' | 'any';
  children: ReactElement;
}

/**
 * <RequirePermission>
 * =============================================================================
 * Route-level authorization guard — the permission-checking counterpart to
 * `<ProtectedRoute>` (which only checks *authentication*). Where `<Can>`
 * conditionally renders a fragment of UI, `<RequirePermission>` redirects an
 * authenticated-but-unauthorized visitor to the **Unauthorized Page** named
 * in the Phase 1.4 spec:
 *
 *   <Route path="/organization/tree" element={
 *     <RequirePermission permission="organization-query.read">
 *       <OrganizationTreePage />
 *     </RequirePermission>
 *   } />
 *
 * This realizes "**Route Protection using existing Auth/RBAC foundation**"
 * for the authorization half of that requirement — `<ProtectedRoute>`
 * (wrapping the shell) already covers the authentication half. Both guards
 * read through `usePermissions`/`PermissionResolutionService`, so a route
 * guarded here and an endpoint guarded by the matching
 * `@RequirePermissions(...)` can never tell the user two different stories
 * about what they're allowed to do — exactly the guarantee `<Can>`'s header
 * documents, applied at the route boundary instead of the render boundary.
 *
 * Deliberately does *not* duplicate `<ProtectedRoute>`'s bootstrapping/
 * authentication handling — it assumes it is mounted inside an
 * already-authenticated subtree (true for every route in this app, which
 * nests its pages under the `<ProtectedRoute><AppShell /></ProtectedRoute>`
 * layout route). A logged-out visitor never reaches this check at all.
 * =============================================================================
 */
export function RequirePermission({ permission, mode = 'all', children }: RequirePermissionProps) {
  const codes = Array.isArray(permission) ? permission : [permission];
  const allowed = usePermissions(codes, mode);

  if (!allowed) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}

export default RequirePermission;
