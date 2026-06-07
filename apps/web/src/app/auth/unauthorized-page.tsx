import { Link } from 'react-router-dom';
import './unauthorized-page.css';

/**
 * UnauthorizedPage
 * =============================================================================
 * The **Unauthorized Page** named in the Phase 1.4 spec's Authentication
 * Experience — the landing spot for an authenticated user who reaches a
 * route their permissions don't cover.
 *
 * Distinct from `<ProtectedRoute>`'s redirect-to-`/login`: that guard answers
 * "are you signed in at all?" (Phase 0.2's authentication boundary); this
 * page answers "you are signed in, but you're not allowed *here*" (Phase
 * 0.3's authorization boundary, `organization-query.read` and friends).
 * Conflating the two would tell an authorized-but-logged-out user and a
 * logged-in-but-unauthorized user the same confusing thing — distinct pages
 * for distinct failure modes is the clearer story for both the user and
 * whoever's reading the route table.
 *
 * Kept route-agnostic and stateless — a single shared destination any
 * permission-gated route can point unauthorized visitors at via
 * `<Navigate to="/unauthorized" replace />`, with a way back to the one
 * place every authenticated user can always reach: the dashboard.
 * =============================================================================
 */
export function UnauthorizedPage() {
  return (
    <div className="unauthorized-page">
      <div className="unauthorized-page__panel" role="alert">
        <h1 className="unauthorized-page__title">You don't have access to this page</h1>
        <p className="unauthorized-page__description">
          Your account doesn't currently hold the permissions this page requires. If you believe
          this is a mistake, contact your organization administrator.
        </p>
        <Link className="unauthorized-page__link" to="/">
          Return to dashboard
        </Link>
      </div>
    </div>
  );
}

export default UnauthorizedPage;
