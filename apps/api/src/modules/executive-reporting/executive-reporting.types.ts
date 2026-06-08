import { ResourceGapSummary } from '../resource-gap/resource-gap.types';
import {
  BalancingOpportunitiesReport,
  PlanningFocusRiskReport,
  WorkforcePressureLevel,
  WorkforcePressureReport,
} from '../resource-planning/resource-planning.types';
import { TransferAgingBucket, TransferPipelineSummary } from '../transfer-intelligence-query/transfer-intelligence-query.types';
import {
  ExecutiveAlert,
  ExecutiveAlertsReport,
  ExecutiveOrganizationSnapshot,
  ExecutivePlanningSnapshot,
  ExecutiveResourceGapSnapshot,
  ExecutiveTransferSnapshot,
} from '../executive-intelligence/executive-intelligence.types';

/**
 * Executive Reporting — response shapes
 * =============================================================================
 * Plain, serialization-ready interfaces for the Phase 5.2 "Executive
 * Reporting & Export Center" — a SECOND-ORDER composition layer that converts
 * Executive Intelligence's (and its four source engines') already-computed
 * outputs into four reusable, "export-ready" management reports: Executive
 * Summary, Workforce, Transfer, and Portfolio. Like `ExecutiveIntelligence
 * Service` before it, this layer never re-derives a figure any sibling engine
 * has already computed — it selects, renames-for-an-audience, and assembles
 * (see `ExecutiveReportingService`'s header for the full "report, don't
 * recompute" rationale and, where one genuinely new tally is unavoidable —
 * the portfolio's project/schedule-stress censuses — exactly why that one is
 * composition-over-already-classified-rows, not new derivation).
 *
 * === The export envelope — `ExecutiveReportEnvelope<TReport>` ===
 * Every report below is returned wrapped in one shared envelope carrying
 * `reportType`/`generatedAt` alongside the `report` body. This is the ENTIRE
 * accommodation this phase makes for "design APIs so PDF/Excel generation can
 * be added later without changing contracts": the JSON response IS the
 * export-ready document — "exporting to JSON" is simply persisting this same
 * response body — and a future PDF/Excel renderer would consume the identical
 * envelope (`reportType` names the template to apply, `generatedAt` timestamps
 * the render, `report` carries the data) without any contract change at all.
 * No separate `/export` route, no `?format=` query parameter, no new
 * persistence — the contract is ALREADY shaped for it.
 * =============================================================================
 */

// --- Shared export envelope --------------------------------------------------

/** The closed vocabulary of report templates this layer can render — one entry per spec-named report, and the literal value `GET /executive-reporting/*` returns as `reportType` so a renderer (this UI today; a PDF/Excel generator tomorrow) knows which template to apply without inspecting the body's shape. */
export type ExecutiveReportType = 'EXECUTIVE_SUMMARY' | 'WORKFORCE' | 'TRANSFER' | 'PORTFOLIO';

/**
 * The shared wrapper every `GET /executive-reporting/*` response is returned
 * in — `reportType` + `generatedAt` (an ISO-8601 timestamp stamped at
 * composition time, the SAME "when was this computed" framing
 * `ResourceGapSummary`-style fresh-on-each-call reads document, made explicit
 * here because an exported document needs to carry its own provenance) +
 * `report` (the body, one of the four shapes below). See this file's header
 * for why this envelope alone satisfies "design for PDF/Excel without
 * changing contracts."
 */
export interface ExecutiveReportEnvelope<TReport> {
  reportType: ExecutiveReportType;
  generatedAt: string;
  report: TReport;
}

// --- Portfolio Report (Query 4 — project & schedule-stress census) -----------

/**
 * The closed, six-value lifecycle vocabulary `Project.status` is governed by
 * (see `WorkflowService.WORKFLOW_DEFINITIONS`'s `'Project'` entity transition
 * graph: `DRAFT → PLANNED/CANCELLED`, `PLANNED → ACTIVE/CANCELLED`,
 * `ACTIVE → ON_HOLD/COMPLETED/CANCELLED`, `ON_HOLD → ACTIVE/CANCELLED`).
 * `Project.status` itself is persisted as a free-form `String` (a deliberate
 * `project-financial-core.prisma` posture this layer does not change — see
 * that schema file's header) — restating the vocabulary here, closed, lets
 * `toProjectStatusCensus` build a zero-filled census exactly the way
 * `ResourceGapSummary.statusCounts` does over ITS closed vocabulary, and
 * throw a loud, documented "drift" error (not silently drop a row) if a
 * status this list doesn't recognize ever appears — see that function's own
 * header for why that is the HONEST failure mode here, not a defensive one.
 */
export type ProjectLifecycleStatus = 'DRAFT' | 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';

/** Canonical census order — lifecycle order, not severity order (there is no "most severe" project status; this is a census, not an escalation feed). */
export const PROJECT_LIFECYCLE_STATUSES: readonly ProjectLifecycleStatus[] = [
  'DRAFT',
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
];

/** The spec's "Project counts" — a zero-filled census of every active project's lifecycle status, plus the total. Composed by tallying `ProjectService.findAll()`'s own already-persisted `status` column — selection and counting of already-stored rows, the same "aggregation of fetched data, not new business logic" posture `ExecutiveAlertsReport.totalCritical/totalWarning` document for THEIR own zero-filled tallies. */
export interface PortfolioProjectCensus {
  totalProjects: number;
  statusCounts: Record<ProjectLifecycleStatus, number>;
}

/**
 * The closed, four-band classification vocabulary
 * `computeScheduleStress`/`CalculatedMetricsService.getScheduleMetric` already
 * assign and persist on `ProjectScheduleMetric.classification` — restated here
 * with one addition this layer introduces: `NOT_CALCULATED`, for any project
 * whose schedule stress has never been computed (`getScheduleMetric` throws
 * `NotFoundException` for these — see `ExecutiveReportingService.
 * tryGetScheduleMetric`'s header for why catching that, and counting the
 * project as `NOT_CALCULATED`, is the HONEST read: "not yet assessed" is a
 * real state a portfolio census must be able to name, not an error to hide).
 * `NOT_CALCULATED` is this layer's only new vocabulary value anywhere — it
 * names an absence, classifies nothing, and computes no score. It also
 * absorbs ONE second case `getScheduleMetric`'s exception alone does not
 * cover: a `ProjectScheduleMetric` row that DOES exist but whose own
 * `classification` is itself persisted as `null` (`computeScheduleStress`
 * returns `classification: null` for a project with zero non-cancelled
 * milestones — "no milestones, nothing to measure," its own header's framing).
 * From a census's vantage point "never calculated" and "calculated, nothing
 * to score" are the SAME observable fact — "no schedule-stress verdict to
 * report" — and `ScheduleStressClassification` itself draws no finer
 * distinction between them; folding both into `NOT_CALCULATED` (see
 * `toScheduleStressCensus`) is restating that existing closed vocabulary
 * honestly, not inventing a finer one it does not support.
 */
export type ScheduleStressClassification = 'ON_TRACK' | 'LOW_RISK' | 'MEDIUM_RISK' | 'HIGH_RISK' | 'NOT_CALCULATED';

/** Canonical census order — healthiest first, `NOT_CALCULATED` last (an "unknown," not a severity tier). */
export const SCHEDULE_STRESS_CLASSIFICATIONS: readonly ScheduleStressClassification[] = [
  'ON_TRACK',
  'LOW_RISK',
  'MEDIUM_RISK',
  'HIGH_RISK',
  'NOT_CALCULATED',
];

/** The spec's "Schedule stress distribution" — a zero-filled census over the closed five-value vocabulary above, tallying each active project's ALREADY-PERSISTED `ProjectScheduleMetric.classification` (or `NOT_CALCULATED` where none exists yet). `totalProjects` is restated here (rather than assumed equal to `PortfolioProjectCensus.totalProjects`) so this census stays self-checking — both totals are computed over the SAME `findAll()` result set and a caller can verify they agree. */
export interface ScheduleStressCensus {
  totalProjects: number;
  classificationCounts: Record<ScheduleStressClassification, number>;
}

/**
 * The spec's "Resource pressure impact" — deliberately rendered as
 * ORGANIZATION-WIDE WORKFORCE-PRESSURE CONTEXT, not a derived per-project
 * "impact score." No join between a project and the employee pool(s) staffing
 * it — let alone between that pool and its workforce-pressure tier — exists
 * anywhere in this codebase (`ProjectStaffingSummary` connects projects to
 * EMPLOYEES and their allocations, never to POOLS or pressure; `Workforce
 * Pressure` is a pure pool-level census with no project dimension at all).
 * Inventing that join here would be exactly the "re-deriving a figure no
 * engine has computed" this whole phase exists to avoid — so instead this
 * carries `ResourcePlanningSummary.pressureCounts`/`totalCriticalPools`
 * through verbatim, framed as "the workforce-pressure backdrop the portfolio
 * is currently delivering against" — an honest side-by-side glance, the SAME
 * "compose, do not invent a cross-engine join that doesn't exist" posture
 * `ExecutiveOrganizationSnapshot`/`PlanningOutlook` both already establish.
 */
export interface PortfolioWorkforceContext {
  pressureCounts: Record<WorkforcePressureLevel, number>;
  totalCriticalPools: number;
}

/**
 * `GET /executive-reporting/portfolio` — the spec's four named sections:
 * project counts, schedule-stress distribution, resource-pressure "impact"
 * (read as organization-wide context — see `PortfolioWorkforceContext`'s
 * header for why), and the SAME cross-domain `ExecutiveAlertsReport`
 * `ExecutiveIntelligenceService.getAlerts` already computes — carried through
 * verbatim because an alert feed is, definitionally, already a single
 * organization-wide list; narrowing it to "portfolio-relevant" alerts would
 * require a project↔pool join this layer has just explained does not exist.
 */
export interface PortfolioReport {
  projectCounts: PortfolioProjectCensus;
  scheduleStressDistribution: ScheduleStressCensus;
  resourcePressureContext: PortfolioWorkforceContext;
  executiveAlerts: ExecutiveAlertsReport;
}

// --- Workforce Report (Query 2 — full carry-through of the planning engine) --

/**
 * `GET /executive-reporting/workforce` — the spec's four named sections,
 * mapped 1:1 onto four already-built engine reads, EVERY ONE carried through
 * in full (not narrowed, not re-selected): `ResourceGapService.getSummary`,
 * `ResourcePlanningService.getPressure`/`getPlanningFocusRisk`/
 * `getBalancingOpportunities`. This is the most direct "report = a named
 * bundle of existing reads" shape in this whole phase — there is no headline
 * to extract, no join to build, no bound to choose; the spec's section names
 * ARE these four engines' own report names, restated as a management bundle
 * an executive can read (or export) as one document instead of four separate
 * dashboard visits. See `ExecutiveReportingService.getWorkforceReport` for
 * the equally direct one-`Promise.all`, zero-derivation composition this
 * documents.
 */
export interface WorkforceReport {
  resourceGapSummary: ResourceGapSummary;
  pressureDistribution: WorkforcePressureReport;
  planningFocusRisks: PlanningFocusRiskReport;
  balancingOpportunities: BalancingOpportunitiesReport;
}

// --- Transfer Report (Query 3 — pipeline, outcome, aging, and flow) ----------

/** A narrow selection from `TransferAgingAnalysis` — `asOf` + the zero-filled `bucketCounts` census, WITHOUT the full per-request `requests[]` list `TransferAgingPage` renders in operational depth. The spec asks for an "aging summary," and a summary is precisely the bucketed census without the roster — the SAME "headline here, full breakdown one click away" relationship `ExecutiveOrganizationSnapshot` documents for `UtilizationSummary`. */
export interface TransferAgingSummary {
  asOf: Date;
  bucketCounts: Record<TransferAgingBucket, number>;
}

/** One pool's transfer-flow tally — a direct, unmodified carry of `TransferPoolAggregate`'s own fields, with `pool` flattened to `poolId`/`poolCode`/`poolName` (the SAME flattening `OrganizationHealthPool`/`PlanningOutlookPressureEntry` apply to their own pool refs, for an identical "one row, no nested ref to chase" reason). */
export interface TransferFlowEntry {
  poolId: string;
  poolCode: string;
  poolName: string;
  totalRequests: number;
  approved: number;
  rejected: number;
  cancelled: number;
}

/**
 * The spec's "Transfer trends" — read as MOVEMENT trends: which pools transfer
 * activity concentrates around, ranked by volume. `TransferIntelligenceQuery
 * Service.getSourceDestinationAnalytics` is the one pre-computed shape in this
 * engine that genuinely answers "where is movement trending" (no calendar-
 * period/monthly aggregation exists anywhere in this codebase — see
 * `ExecutiveReportingService`'s header for why building one here would be new
 * derivation, not composition, and is therefore deliberately out of scope).
 * Bounded at `EXECUTIVE_REPORT_HIGHLIGHT_LIMIT` (`5`) — the SAME "no silent
 * caps; carry the unbounded total alongside the bounded cut" posture
 * `PlanningOutlook`'s `topPressurePools`/`topOpportunities` establish, hence
 * `totalSourcePools`/`totalDestinationPools` sit right beside the bounded
 * lists below them.
 */
export interface TransferTrends {
  totalSourcePools: number;
  totalDestinationPools: number;
  topSourcePools: TransferFlowEntry[];
  topDestinationPools: TransferFlowEntry[];
}

/**
 * `GET /executive-reporting/transfers` — the spec's five named sections:
 * pipeline counts (`TransferPipelineSummary`, carried verbatim), approval/
 * rejection rate (`TransferIntelligenceSummary`'s own two outcome figures,
 * `null` carried through under the identical "no decided request yet"
 * condition), an aging summary (a narrow selection — see
 * `TransferAgingSummary`'s header), and transfer trends (read as movement
 * concentration — see `TransferTrends`'s header for the explicit "this is the
 * honest mapping; a calendar-period trend does not exist to compose from").
 */
export interface TransferReport {
  pipelineCounts: TransferPipelineSummary;
  approvalRate: number | null;
  rejectionRate: number | null;
  agingSummary: TransferAgingSummary;
  transferTrends: TransferTrends;
}

// --- Executive Summary Report (Query 1 — the front-door management bundle) ---

/** The portfolio slice of the Executive Summary Report — the SAME two censuses `PortfolioReport` carries in full, restated here as a "health" headline (an executive summary names sections "health," not "census" — the same audience-appropriate renaming `ExecutiveSummaryReport`'s header explains this whole report performs without changing a single figure underneath). */
export interface ExecutiveSummaryReportPortfolioHighlights {
  projectCounts: PortfolioProjectCensus;
  scheduleStressDistribution: ScheduleStressCensus;
}

/** The workforce slice of the Executive Summary Report — `ExecutiveSummary.resourceGap`/`.planning`, carried through verbatim from `ExecutiveIntelligenceService.getSummary` (this layer's own front-door read), restated under an executive-summary-appropriate heading. */
export interface ExecutiveSummaryReportWorkforceHighlights {
  resourceGap: ExecutiveResourceGapSnapshot;
  planning: ExecutivePlanningSnapshot;
}

/** The escalation slice of the Executive Summary Report — the zero-filled `{totalCritical, totalWarning}` census carried verbatim from `ExecutiveAlertsReport`, plus a `CRITICAL`-first `topAlerts` cut bounded at `EXECUTIVE_REPORT_HIGHLIGHT_LIMIT` (the SAME "headline count + bounded, ranked, stated cut" shape `PlanningOutlook` establishes — `totalCritical`/`totalWarning` mean a caller always knows exactly how much sits beyond `topAlerts`). */
export interface ExecutiveSummaryReportAlertHighlights {
  totalCritical: number;
  totalWarning: number;
  topAlerts: ExecutiveAlert[];
}

/**
 * `GET /executive-reporting/executive-summary` — the spec's front-door
 * management bundle: one organization-wide headline per named section
 * (Organization overview, Portfolio health, Workforce health, Transfer
 * performance, Critical alerts), each a verbatim carry or a documented,
 * bounded selection from an already-computed sibling read — see
 * `ExecutiveReportingService.getExecutiveSummaryReport` for exactly which
 * (never recomputed; this is, structurally, `ExecutiveSummary` one more
 * composition layer out, the same relationship `ExecutiveSummary` itself has
 * to its four source engines' own "front door" reads).
 */
export interface ExecutiveSummaryReport {
  organizationOverview: ExecutiveOrganizationSnapshot;
  portfolioHealth: ExecutiveSummaryReportPortfolioHighlights;
  workforceHealth: ExecutiveSummaryReportWorkforceHighlights;
  transferPerformance: ExecutiveTransferSnapshot;
  criticalAlerts: ExecutiveSummaryReportAlertHighlights;
}
