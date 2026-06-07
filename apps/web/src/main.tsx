import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import * as ReactDOM from 'react-dom/client';
import App from './app/app';
import { AuditProvider } from './app/audit/audit-context';
import { AuthProvider } from './app/auth/auth-context';
import { PermissionProvider } from './app/auth/permission-context';
import { FeatureFlagProvider } from './app/feature-flags/feature-flag-context';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement,
);

root.render(
  <StrictMode>
    <BrowserRouter>
      {/*
        AuthProvider wraps the whole router tree so that every route — and
        every future module's screens — can call `useAuth()` for the current
        session, and so `<ProtectedRoute>` (see ./app/auth/protected-route)
        has a context to read from. This is the Phase 0.2 "Auth Context"
        foundation; it intentionally renders no UI of its own.

        PermissionProvider is nested *inside* AuthProvider — it derives the
        current user's effective permission set from the same `/auth/me`
        payload AuthContext already resolves (see auth-context.tsx), so it
        needs `useAuth()` to be available. This is the Phase 0.3 "Permission
        Context" foundation, consumed via `usePermission`/`usePermissions`
        and the declarative `<Can>` permission-based-rendering primitive
        (see ./app/auth/permission-context and ./app/auth/can).

        FeatureFlagProvider is nested alongside it (also inside AuthProvider)
        — it watches `useAuth()` for session-state *transitions* (bootstrap /
        login / logout) to know when to (re)resolve the current user's
        feature-flag map from `GET /api/feature-flags/me`, but — unlike
        PermissionProvider — fetches that map independently rather than
        deriving it from the `/auth/me` payload (release-state is a distinct
        concern from identity; see its header comment for the full
        rationale). This is the Phase 0.4 "Feature Flag Foundation",
        consumed via `useFeatureFlag` and the declarative `<FeatureGate>`
        rendering primitive (see ./app/feature-flags/feature-flag-context and
        ./app/feature-flags/feature-gate).

        AuditProvider is nested innermost. Unlike its three siblings, it
        carries no session-derived *state* of its own — it is purely the
        **Audit Context** named in the Phase 0.5 spec, a thin, shared
        API-access layer (`fetchEntityTimeline`/`fetchRecent`) that any
        screen can call on demand via `useAudit()`. It does not need
        `useAuth()` (no session-transition watching — each fetch is scoped
        to whatever entity the calling component is currently showing, not
        to "the current session"), so its position in the tree is really
        just "available wherever `<AuditTimeline>` (see
        ./app/audit/audit-timeline) might be rendered" — which, in practice,
        means everywhere. See ./app/audit/audit-context for the full
        rationale behind its deliberately different (state-free,
        fetch-on-demand) shape.
      */}
      <AuthProvider>
        <PermissionProvider>
          <FeatureFlagProvider>
            <AuditProvider>
              <App />
            </AuditProvider>
          </FeatureFlagProvider>
        </PermissionProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
