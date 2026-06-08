import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import * as ReactDOM from 'react-dom/client';
import App from './app/app';
import { AuditProvider } from './app/audit/audit-context';
import { AuthProvider } from './app/auth/auth-context';
import { PermissionProvider } from './app/auth/permission-context';
import { ExecutiveIntelligenceProvider } from './app/executive-intelligence/executive-intelligence-context';
import { ExecutiveReportingProvider } from './app/executive-reporting/executive-reporting-context';
import { FeatureFlagProvider } from './app/feature-flags/feature-flag-context';
import { OrganizationQueryProvider } from './app/organization-query/organization-query-context';
import { ProjectIntelligenceProvider } from './app/project-intelligence/project-intelligence-context';
import { ResourceGapProvider } from './app/resource-gap/resource-gap-context';
import { ResourcePlanningProvider } from './app/resource-planning/resource-planning-context';
import { TransferIntelligenceProvider } from './app/transfer-intelligence/transfer-intelligence-context';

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

        OrganizationQueryProvider is nested next — the Phase 1.4 addition
        backing the Organization Query pages and Dashboard Home. It shares
        `AuditProvider`'s "thin, state-free, fetch-on-demand API-access layer"
        shape exactly (`fetchOrganizationTree`/`fetchPoolCapacity`/... rather
        than any cached session-derived state), for the identical reason: each
        page wants its *own* `(loading, error, data)` lifecycle scoped to
        whichever Organization Query endpoint it renders, not a shared cache
        with five different invalidation stories. See
        ./app/organization-query/organization-query-context for the full
        rationale.

        ProjectIntelligenceProvider is nested innermost of all — the Phase 2.5
        addition backing `ProjectIntelligencePage`'s single composed-aggregate
        read surface (`GET /organization/projects/:projectId/intelligence-summary`).
        It is `OrganizationQueryProvider`'s direct sibling in spirit: the exact
        same "thin, state-free, fetch-on-demand API-access layer" shape — one
        `fetchProjectIntelligence(projectId)` rather than cached state — for
        the identical reason restated once more here because it bears
        repeating: a project-scoped detail page wants its own
        `(loading, error, data)` lifecycle, not a shared cache rebuilt every
        time `:projectId` changes. See
        ./app/project-intelligence/project-intelligence-context for the full
        rationale, including the one place it deliberately diverges from
        `OrganizationQueryContext` (Decimal fields stay `string`, not `number`).

        TransferIntelligenceProvider is nested innermost of all — the Phase
        3.2 addition backing the five Transfer Intelligence pages
        (`GET /transfer-intelligence/*`). It is `OrganizationQueryProvider`'s
        direct sibling in spirit and shape once again: five independent
        `fetchX(): Promise<...>` seams, no cached state of its own, each page
        owning its own `(loading, error, data)` lifecycle via the same shared
        `useQueryResource` hook. Unlike `ProjectIntelligenceProvider`, it has
        no `Prisma.Decimal` boundary to mind at all — `TransferRequest` (see
        its schema) carries none, so every figure this layer computes or
        passes through is already a plain `number`/`string`/`null`. See
        ./app/transfer-intelligence/transfer-intelligence-context for the
        full rationale.

        ResourceGapProvider is nested innermost of all — the Phase 4.1
        addition backing the three Resource Gap pages
        (`GET /resource-gap/*`). It is `TransferIntelligenceProvider`'s direct
        sibling in spirit and shape once again: four independent
        `fetchX(): Promise<...>` seams (one parameterized by `poolId`), no
        cached state of its own, each page owning its own
        `(loading, error, data)` lifecycle via the same shared
        `useQueryResource` hook. Like `TransferIntelligenceProvider`, it has
        no `Prisma.Decimal` boundary to mind — `ResourceGapService` normalizes
        every `Decimal` to `number` at the query boundary (see that service's
        `toNumber`/`round2` helpers), so every figure this layer passes
        through is already a plain `number`/`string`/`null`. See
        ./app/resource-gap/resource-gap-context for the full rationale.

        ResourcePlanningProvider is nested innermost of all — the Phase 4.2
        addition backing the four Resource Planning Intelligence pages
        (`GET /resource-planning/*`). It is `ResourceGapProvider`'s direct
        sibling in spirit and shape once again: four independent
        `fetchX(): Promise<...>` seams, no cached state of its own, each page
        owning its own `(loading, error, data)` lifecycle via the same shared
        `useQueryResource` hook. Like `ResourceGapProvider`, it has no
        `Prisma.Decimal` boundary to mind — `ResourcePlanningService` composes
        ENTIRELY over `ResourceGapService`'s own already-normalized outputs
        (nothing here ever touches a `Decimal`), so every figure this layer
        passes through is already a plain `number`/`string`/`null`. See
        ./app/resource-planning/resource-planning-context for the full rationale.

        ExecutiveIntelligenceProvider is nested innermost of all — the Phase
        5.1 addition backing the four Executive Intelligence pages
        (`GET /executive-intelligence/*`). It is `ResourcePlanningProvider`'s
        direct sibling in spirit and shape once again: four independent
        `fetchX(): Promise<...>` seams, no cached state of its own, each page
        owning its own `(loading, error, data)` lifecycle via the same shared
        `useQueryResource` hook. Like every provider above it, it has no
        `Prisma.Decimal` boundary to mind — `ExecutiveIntelligenceService`
        composes ENTIRELY over its four sibling services' own
        already-normalized outputs (nothing here ever touches a `Decimal`),
        so every figure this layer passes through is already a plain
        `number`/`string`/`null`. See
        ./app/executive-intelligence/executive-intelligence-context for the
        full rationale.

        ExecutiveReportingProvider is nested innermost of all — the Phase 5.2
        addition backing the five Executive Reporting pages
        (`GET /executive-reporting/*`). It is `ExecutiveIntelligenceProvider`'s
        direct sibling in spirit and shape once again: four independent
        `fetchX(): Promise<ExecutiveReportEnvelope<...>>` seams, no cached
        state of its own, each page owning its own `(loading, error, data)`
        lifecycle via the same shared `useQueryResource` hook. Like every
        provider above it, it has no `Prisma.Decimal` boundary to mind —
        `ExecutiveReportingService` composes ENTIRELY over six sibling
        services' own already-normalized outputs (nothing here ever touches a
        `Decimal`), so every figure this layer passes through is already a
        plain `number`/`string`/`null`. See
        ./app/executive-reporting/executive-reporting-context for the full
        rationale.
      */}
      <AuthProvider>
        <PermissionProvider>
          <FeatureFlagProvider>
            <AuditProvider>
              <OrganizationQueryProvider>
                <ProjectIntelligenceProvider>
                  <TransferIntelligenceProvider>
                    <ResourceGapProvider>
                      <ResourcePlanningProvider>
                        <ExecutiveIntelligenceProvider>
                          <ExecutiveReportingProvider>
                            <App />
                          </ExecutiveReportingProvider>
                        </ExecutiveIntelligenceProvider>
                      </ResourcePlanningProvider>
                    </ResourceGapProvider>
                  </TransferIntelligenceProvider>
                </ProjectIntelligenceProvider>
              </OrganizationQueryProvider>
            </AuditProvider>
          </FeatureFlagProvider>
        </PermissionProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
