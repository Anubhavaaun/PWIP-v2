import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage } from './auth/login-page';
import { ProtectedRoute } from './auth/protected-route';
import { RequirePermission } from './auth/require-permission';
import { UnauthorizedPage } from './auth/unauthorized-page';
import { DashboardHome } from './dashboard/dashboard-home';
import { ExecutiveAlertsPage } from './executive-intelligence/executive-alerts-page';
import { ExecutiveDashboardPage } from './executive-intelligence/executive-dashboard-page';
import { OrganizationHealthPage } from './executive-intelligence/organization-health-page';
import { PlanningOutlookPage } from './executive-intelligence/planning-outlook-page';
import { ExecutiveReportsDashboardPage } from './executive-reporting/executive-reports-dashboard-page';
import { ExecutiveSummaryReportPage } from './executive-reporting/executive-summary-report-page';
import { PortfolioReportPage } from './executive-reporting/portfolio-report-page';
import { TransferReportPage } from './executive-reporting/transfer-report-page';
import { WorkforceReportPage } from './executive-reporting/workforce-report-page';
import { AppShell } from './layout/app-shell';
import { EmployeeUtilizationPage } from './organization/employee-utilization-page';
import { OrganizationTreePage } from './organization/organization-tree-page';
import { PoolCapacityPage } from './organization/pool-capacity-page';
import { ProjectStaffingPage } from './organization/project-staffing-page';
import { UtilizationSummaryPage } from './organization/utilization-summary-page';
import { ProjectIntelligencePage } from './project-intelligence/project-intelligence-page';
import { CriticalShortagesPage } from './resource-gap/critical-shortages-page';
import { PoolGapAnalysisPage } from './resource-gap/pool-gap-analysis-page';
import { ResourceGapDashboardPage } from './resource-gap/resource-gap-dashboard-page';
import { BalancingOpportunitiesPage } from './resource-planning/balancing-opportunities-page';
import { PlanningFocusRiskPage } from './resource-planning/planning-focus-risk-page';
import { ResourcePlanningDashboardPage } from './resource-planning/resource-planning-dashboard-page';
import { WorkforcePressurePage } from './resource-planning/workforce-pressure-page';
import { EmployeeTransferHistoryPage } from './transfer-intelligence/employee-transfer-history-page';
import { TransferAgingPage } from './transfer-intelligence/transfer-aging-page';
import { TransferDashboardPage } from './transfer-intelligence/transfer-dashboard-page';
import { TransferPipelinePage } from './transfer-intelligence/transfer-pipeline-page';
import { TransferSourceDestinationPage } from './transfer-intelligence/transfer-source-destination-page';

/**
 * App
 * =============================================================================
 * Phase 1.4 — Dashboard Foundation & UI Shell. Top-level route table for the
 * first usable PWIP web application, built entirely on the Phase 1.3
 * Organization Query Layer.
 *
 * Route shape, by spec section:
 *
 *  - **Authentication Experience**: `/login` and `/unauthorized` are the only
 *    routes reachable while signed out (or, for `/unauthorized`, reachable by
 *    a signed-in user who lacks a route's required permission). Session
 *    bootstrap and logout are not routes — they are `AuthContext` behaviours
 *    already wired in `main.tsx` / `HeaderBar`.
 *
 *  - **Application Shell + Route Protection**: every other route nests under
 *    one layout route, `<ProtectedRoute><AppShell /></ProtectedRoute>` — a
 *    single authentication guard plus the persistent sidebar/header frame for
 *    every page that needs them. `<AppShell>` renders an `<Outlet />` for the
 *    nested page.
 *
 *  - **Dashboard Home**: the shell's index route (`/`).
 *
 *  - **The five Organization Query pages**: each wrapped in
 *    `<RequirePermission permission="organization-query.read">` — the route-
 *    level authorization guard that mirrors `OrganizationQueryController`'s
 *    `@RequirePermissions('organization-query.read')` (Phase 1.3) and sends
 *    an unauthorized visitor to `/unauthorized` rather than rendering a page
 *    whose every fetch would 403. This is "**Permission-aware navigation**"
 *    and "**Route Protection**" applied together: `<SidebarNav>` (via `<Can>`)
 *    hides the links, and this guard backstops any visitor who arrives by
 *    URL anyway — two layers reading the exact same permission code.
 *
 *  - **Project Intelligence** (`/organization/projects/:projectId/intelligence`,
 *    Phase 2.5): a project-scoped DETAIL route — the first route in this table
 *    to carry a URL param — reached by drilling down from a row in
 *    `ProjectStaffingPage`'s table, not from a static sidebar entry (a
 *    parameterized destination has no single static link to gate). Wrapped in
 *    `<RequirePermission permission="project.read">`, mirroring
 *    `ProjectIntelligenceQueryController`'s own
 *    `@RequirePermissions('project.read')` guard — the same "two layers
 *    reading the same permission code" posture as the five routes above, just
 *    keyed to the permission code the new aggregate's OWN controller actually
 *    enforces (it composes `ProjectService`/`ProjectFinancialService`/etc.,
 *    not `OrganizationQueryService` — so it carries `project.read`, not
 *    `organization-query.read`).
 *
 *  - **Transfer Intelligence** (`/transfer-intelligence`, `/transfer-
 *    intelligence/pipeline`, `/transfer-intelligence/aging`, `/transfer-
 *    intelligence/source-destination`, `/transfer-intelligence/employees`,
 *    Phase 3.2): five flat, ORGANIZATION-WIDE routes — the Transfer-domain
 *    mirror of the five Organization Query routes above, right down to the
 *    "static sidebar entries, gated by one shared permission" shape (compare
 *    Project Intelligence's single project-scoped DETAIL route, reachable
 *    only by drilling down — there is no list of "transfer requests by
 *    employee" anywhere in this UI to drill down FROM, so
 *    `/transfer-intelligence/employees` is a small lookup-by-id form, not a
 *    parameterized landing route; see `EmployeeTransferHistoryPage`'s header
 *    for the full "why a form, not a route param" reasoning). Each wrapped in
 *    `<RequirePermission permission="transfer.read">`, mirroring
 *    `TransferIntelligenceQueryController`'s own
 *    `@RequirePermissions('transfer.read')` guard on every one of its five
 *    routes — the same "two layers reading the same permission code" posture,
 *    keyed to the one permission that controller's header explains is the
 *    natural, zero-new-surface choice (every figure here is computed
 *    exclusively from rows already readable by anyone holding `transfer.read`).
 *
 *  - **Resource Gap** (`/resource-gap`, `/resource-gap/pools`,
 *    `/resource-gap/critical`, Phase 4.1): three flat, ORGANIZATION-WIDE
 *    routes — the Resource-Gap-domain mirror of the Transfer Intelligence
 *    routes above, generalized down to the three views the spec actually
 *    names ("Resource Gap Dashboard", "Pool Gap Analysis page", "Critical
 *    Shortages page" — no employee-scoped detail view exists in this phase,
 *    so there is no fourth, parameterized route the way Transfer Intelligence
 *    has `/transfer-intelligence/employees`; `GET /resource-gap/pools/:poolId`
 *    is exposed by the API for future drill-down use but has no page of its
 *    own yet — `PoolGapAnalysisPage`'s table already shows every pool's full
 *    breakdown side by side, so there is nothing a single-pool detail view
 *    would reveal that isn't already on that table, row by row). Each wrapped
 *    in `<RequirePermission permission="organization-query.read">`, mirroring
 *    `ResourceGapController`'s own `@RequirePermissions('organization-query.read')`
 *    guard on every one of its four routes — the same "two layers reading the
 *    same permission code" posture, keyed to the permission that controller's
 *    header explains is the natural, zero-new-surface choice (every figure
 *    this engine surfaces is computed exclusively from `EmployeePool`/`ZIC`/
 *    `Employee`/`GradeMaster`/`Allocation` rows already readable by anyone
 *    holding `organization-query.read`).
 *
 *  - **Resource Planning Intelligence** (`/resource-planning`, `/resource-
 *    planning/pressure`, `/resource-planning/planning-focus-risk`,
 *    `/resource-planning/balancing-opportunities`, Phase 4.2): four flat,
 *    ORGANIZATION-WIDE routes — the Resource-Planning-domain mirror of the
 *    Resource Gap routes immediately above, generalized down to the four
 *    views the spec actually names ("Resource Planning Dashboard", "Workforce
 *    Pressure View", "Planning-Focus Risk View", "Balancing Opportunities
 *    View" — no `:id`-scoped detail route exists here at all, the same "every
 *    recommendation type is already an organization-wide read with nothing
 *    deeper to drill into" reasoning `ResourcePlanningController`'s header
 *    documents). Each wrapped in `<RequirePermission permission="organization-
 *    query.read">`, mirroring `ResourcePlanningController`'s own
 *    `@RequirePermissions('organization-query.read')` guard on every one of
 *    its four routes — the SAME "two layers reading the same permission code"
 *    posture, keyed to the SAME permission `ResourceGapController` carries
 *    (this layer composes over `ResourceGapService`, never re-queries, so it
 *    carries the identical permission its source engine does — see that
 *    controller's header for the full "a caller who can already see X gains no
 *    new visibility from seeing X re-expressed" reasoning this restates one
 *    composition further out).
 *
 *  - **Executive Intelligence & Reporting** (`/executive-intelligence`,
 *    `/executive-intelligence/alerts`, `/executive-intelligence/organization-
 *    health`, `/executive-intelligence/planning-outlook`, Phase 5.1): four
 *    flat, ORGANIZATION-WIDE routes — a CROSS-DOMAIN COMPOSITION layer over
 *    all four read engines above (Organization Query, Transfer Intelligence,
 *    Resource Gap, Resource Planning), re-projecting their already-computed
 *    outputs into one executive-altitude headline summary, a cross-domain
 *    alert feed, a per-pool health rollup, and a bounded planning outlook —
 *    never re-deriving a single figure any of those four engines has already
 *    computed (see `ExecutiveIntelligenceService`'s header for the full
 *    "composition, not a new analytics engine" rationale). Each wrapped in
 *    the SAME `<RequirePermission permission="organization-query.read">` —
 *    the identical "a caller who can already see X across four separate
 *    dashboards gains no new visibility from seeing X composed into one"
 *    posture `ExecutiveIntelligenceController`'s header documents at length,
 *    restated here one composition layer further out still.
 *
 *  - **Executive Reporting & Export Center** (`/executive-reporting`,
 *    `/executive-reporting/executive-summary`, `/executive-reporting/
 *    workforce`, `/executive-reporting/transfers`, `/executive-reporting/
 *    portfolio`, Phase 5.2): five flat, ORGANIZATION-WIDE routes — a
 *    SECOND-ORDER composition layer that converts Executive Intelligence's
 *    (and its four source engines') already-computed outputs into four
 *    reusable, export-ready management reports (Executive Summary, Workforce,
 *    Transfer, Portfolio), each wrapped in one shared envelope carrying
 *    `reportType`/`generatedAt` — "exporting to JSON" is simply persisting
 *    that response body; no separate `/export` route or `?format=` parameter
 *    exists (see `ExecutiveReportEnvelope`'s header for the full "the
 *    contract is already shaped for PDF/Excel" rationale). Never re-derives a
 *    single figure any sibling engine has already computed (see
 *    `ExecutiveReportingService`'s header for the full "report, don't
 *    recompute" posture). Each wrapped in the SAME `<RequirePermission
 *    permission="organization-query.read">` — the identical "a caller who can
 *    already see X across several separate dashboards gains no new visibility
 *    from seeing X assembled into one exportable document" posture
 *    `ExecutiveIntelligenceController`'s header documents at length, restated
 *    here one composition layer further out again.
 *
 *  - A trailing wildcard redirects anything unmatched back to `/` — inside
 *    the shell, `<ProtectedRoute>` takes over from there for signed-out
 *    visitors exactly as it does for every other shell route.
 * =============================================================================
 */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<DashboardHome />} />

        <Route
          path="/organization/tree"
          element={
            <RequirePermission permission="organization-query.read">
              <OrganizationTreePage />
            </RequirePermission>
          }
        />
        <Route
          path="/organization/pool-capacity"
          element={
            <RequirePermission permission="organization-query.read">
              <PoolCapacityPage />
            </RequirePermission>
          }
        />
        <Route
          path="/organization/project-staffing"
          element={
            <RequirePermission permission="organization-query.read">
              <ProjectStaffingPage />
            </RequirePermission>
          }
        />
        <Route
          path="/organization/employee-utilization"
          element={
            <RequirePermission permission="organization-query.read">
              <EmployeeUtilizationPage />
            </RequirePermission>
          }
        />
        <Route
          path="/organization/utilization"
          element={
            <RequirePermission permission="organization-query.read">
              <UtilizationSummaryPage />
            </RequirePermission>
          }
        />

        <Route
          path="/organization/projects/:projectId/intelligence"
          element={
            <RequirePermission permission="project.read">
              <ProjectIntelligencePage />
            </RequirePermission>
          }
        />

        <Route
          path="/transfer-intelligence"
          element={
            <RequirePermission permission="transfer.read">
              <TransferDashboardPage />
            </RequirePermission>
          }
        />
        <Route
          path="/transfer-intelligence/pipeline"
          element={
            <RequirePermission permission="transfer.read">
              <TransferPipelinePage />
            </RequirePermission>
          }
        />
        <Route
          path="/transfer-intelligence/aging"
          element={
            <RequirePermission permission="transfer.read">
              <TransferAgingPage />
            </RequirePermission>
          }
        />
        <Route
          path="/transfer-intelligence/source-destination"
          element={
            <RequirePermission permission="transfer.read">
              <TransferSourceDestinationPage />
            </RequirePermission>
          }
        />
        <Route
          path="/transfer-intelligence/employees"
          element={
            <RequirePermission permission="transfer.read">
              <EmployeeTransferHistoryPage />
            </RequirePermission>
          }
        />

        <Route
          path="/resource-gap"
          element={
            <RequirePermission permission="organization-query.read">
              <ResourceGapDashboardPage />
            </RequirePermission>
          }
        />
        <Route
          path="/resource-gap/pools"
          element={
            <RequirePermission permission="organization-query.read">
              <PoolGapAnalysisPage />
            </RequirePermission>
          }
        />
        <Route
          path="/resource-gap/critical"
          element={
            <RequirePermission permission="organization-query.read">
              <CriticalShortagesPage />
            </RequirePermission>
          }
        />

        <Route
          path="/resource-planning"
          element={
            <RequirePermission permission="organization-query.read">
              <ResourcePlanningDashboardPage />
            </RequirePermission>
          }
        />
        <Route
          path="/resource-planning/pressure"
          element={
            <RequirePermission permission="organization-query.read">
              <WorkforcePressurePage />
            </RequirePermission>
          }
        />
        <Route
          path="/resource-planning/planning-focus-risk"
          element={
            <RequirePermission permission="organization-query.read">
              <PlanningFocusRiskPage />
            </RequirePermission>
          }
        />
        <Route
          path="/resource-planning/balancing-opportunities"
          element={
            <RequirePermission permission="organization-query.read">
              <BalancingOpportunitiesPage />
            </RequirePermission>
          }
        />

        <Route
          path="/executive-intelligence"
          element={
            <RequirePermission permission="organization-query.read">
              <ExecutiveDashboardPage />
            </RequirePermission>
          }
        />
        <Route
          path="/executive-intelligence/alerts"
          element={
            <RequirePermission permission="organization-query.read">
              <ExecutiveAlertsPage />
            </RequirePermission>
          }
        />
        <Route
          path="/executive-intelligence/organization-health"
          element={
            <RequirePermission permission="organization-query.read">
              <OrganizationHealthPage />
            </RequirePermission>
          }
        />
        <Route
          path="/executive-intelligence/planning-outlook"
          element={
            <RequirePermission permission="organization-query.read">
              <PlanningOutlookPage />
            </RequirePermission>
          }
        />

        <Route
          path="/executive-reporting"
          element={
            <RequirePermission permission="organization-query.read">
              <ExecutiveReportsDashboardPage />
            </RequirePermission>
          }
        />
        <Route
          path="/executive-reporting/executive-summary"
          element={
            <RequirePermission permission="organization-query.read">
              <ExecutiveSummaryReportPage />
            </RequirePermission>
          }
        />
        <Route
          path="/executive-reporting/workforce"
          element={
            <RequirePermission permission="organization-query.read">
              <WorkforceReportPage />
            </RequirePermission>
          }
        />
        <Route
          path="/executive-reporting/transfers"
          element={
            <RequirePermission permission="organization-query.read">
              <TransferReportPage />
            </RequirePermission>
          }
        />
        <Route
          path="/executive-reporting/portfolio"
          element={
            <RequirePermission permission="organization-query.read">
              <PortfolioReportPage />
            </RequirePermission>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
