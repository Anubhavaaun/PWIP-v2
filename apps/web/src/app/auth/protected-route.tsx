import { ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth-context';

/**
 * ProtectedRoute
 * =============================================================================
 * Route-level guard required by the Phase 0.2 spec — wraps any element that
 * should only be reachable by an authenticated session:
 *
 *   <Route path="/dashboard" element={
 *     <ProtectedRoute><DashboardPage /></ProtectedRoute>
 *   } />
 *
 * Behaviour:
 *  - While the session is bootstrapping (resolving a persisted token), it
 *    renders nothing rather than redirecting — this prevents a flash of the
 *    login page for users who actually have a valid session.
 *  - Once resolved, an authenticated session renders `children`; an
 *    unauthenticated one redirects to `/login`, preserving the original
 *    location in router state so the login page can return the user to where
 *    they were headed after a successful sign-in.
 * =============================================================================
 */
export function ProtectedRoute({ children }: { children: ReactElement }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return null;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children;
}
