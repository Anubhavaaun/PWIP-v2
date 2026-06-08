import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * ExecutiveReportingContext
 * =============================================================================
 * Type-safe frontend client for the Phase 5.2 "Executive Reporting & Export
 * Center" read layer — the four endpoints under
 * `/api/executive-reporting/*` this UI is built entirely on top of:
 *
 *   GET /executive-reporting/executive-summary
 *   GET /executive-reporting/workforce
 *   GET /executive-reporting/transfers
 *   GET /executive-reporting/portfolio
 *
 * Every interface below is a deliberate, field-for-field mirror of its
 * backend counterpart in
 * `apps/api/.../executive-reporting/executive-reporting.types.ts` — right
 * down to *why* each field is shaped the way it is (see that file's header
 * for the full "every shape here is a verbatim carry-through, a documented
 * selection, or — in two well-contained cases — a tally over already-
 * classified rows; this layer reports, it does not re-derive" rationale this
 * mirrors verbatim).
 *
 * === The "small, intentional duplication across siblings" posture ===
 * Several shapes below (`ResourceGapSummary`, `WorkforcePressureReport`,
 * `PlanningFocusRiskReport`, `BalancingOpportunitiesReport`,
 * `TransferPipelineSummary`, `TransferAgingBucket`, `ExecutiveAlert`, …) are
 * byte-for-byte restatements of types `ResourceGapContext`/
 * `ResourcePlanningContext`/`TransferIntelligenceContext`/
 * `ExecutiveIntelligenceContext` already declare for their OWN endpoints'
 * response shapes. This is the SAME deliberate duplication
 * `ExecutiveIntelligenceContext`'s own header documents (which itself
 * restates `ResourcePlanningContext`'s declarations) — each context owns its
 * own, independently-readable response vocabulary rather than reaching across
 * a sibling's module boundary; see any of those headers for the full "one
 * mockable seam per view, no accidental coupling between unrelated screens'
 * type evolution" rationale this restates one composition layer further out.
 *
 * === Boundary conversions this context performs ===
 * `ExecutiveReportingService` returns plain `number`/`string`/`null`/`Date`-
 * as-ISO-string figures for everything it surfaces — it composes ENTIRELY
 * over six sibling services' own already-normalized outputs (every
 * `Prisma.Decimal` was normalized to `number` at THEIR query boundaries;
 * nothing here re-touches a `Decimal` at all) — so, exactly like
 * `ExecutiveIntelligenceContext`, there is NO `Decimal` boundary to mind here
 * either. The ONE wire-shape note worth naming explicitly: `TransferAging
 * Summary.asOf` and `ExecutiveReportEnvelope.generatedAt` both cross the wire
 * as ISO-8601 strings (`Date`/`new Date().toISOString()` on the backend,
 * JSON has no `Date` type) — declared `string` here, the SAME "Decimal stays
 * `string`" wire-honesty posture `ProjectIntelligenceContext` documents for
 * its own boundary, generalized here from numeric precision to date
 * serialization. A consuming page that needs a `Date` parses it with
 * `new Date(value)`, exactly as `TransferIntelligenceContext`'s own
 * `TransferAgingAnalysis.asOf` consumers already do.
 *
 * Shaped as a thin **API-access context** — `fetchX(): Promise<...>` with no
 * cached state of its own — exactly like `ExecutiveIntelligenceContext`/
 * `ResourcePlanningContext`/`ResourceGapContext`/`TransferIntelligenceContext`/
 * `OrganizationQueryContext` (see any of their headers for the full "own your
 * own async lifecycle, one provider, one mockable seam per view" rationale).
 * =============================================================================
 */

// --- Shared export envelope ---------------------------------------------------

/** The closed vocabulary of report templates this layer can render — restated, byte-for-byte, from the backend `ExecutiveReportType`. Names which of the four report shapes below `report` carries, and — looking ahead — which template a future PDF/Excel renderer should apply. */
export type ExecutiveReportType = 'EXECUTIVE_SUMMARY' | 'WORKFORCE' | 'TRANSFER' | 'PORTFOLIO';

/** The shared wrapper every `GET /executive-reporting/*` response arrives in — restated, byte-for-byte, from the backend `ExecutiveReportEnvelope<TReport>`. `generatedAt` is an ISO-8601 string (see this file's header "boundary conversions" note) — parse with `new Date(envelope.generatedAt)` if a `Date` is needed. This envelope alone is the entire "export-ready, future-proofed for PDF/Excel" contract — see the backend type's header for why no separate `/export` route or `?format=` parameter exists. */
export interface ExecutiveReportEnvelope<TReport> {
  reportType: ExecutiveReportType;
  generatedAt: string;
  report: TReport;
}

// --- Shared closed vocabularies (restated from sibling contexts — see header) -

/** Restated, byte-for-byte, from `ResourceGapContext`/`ExecutiveIntelligenceContext`'s own identical declarations. */
export type ResourceGapStatus = 'BALANCED' | 'SHORTAGE' | 'SURPLUS' | 'CRITICAL_SHORTAGE';

/** Restated, byte-for-byte, from `ResourcePlanningContext`/`ExecutiveIntelligenceContext`'s own identical declarations. */
export type WorkforcePressureLevel = 'LOW_PRESSURE' | 'MEDIUM_PRESSURE' | 'HIGH_PRESSURE' | 'CRITICAL_PRESSURE';

/** Canonical census display order — most-severe-first. Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration. */
export const WORKFORCE_PRESSURE_LEVELS: readonly WorkforcePressureLevel[] = [
  'CRITICAL_PRESSURE',
  'HIGH_PRESSURE',
  'MEDIUM_PRESSURE',
  'LOW_PRESSURE',
];

/** Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration. */
export type PlanningFocusRiskLevel = 'WATCH' | 'ELEVATED' | 'SEVERE';

/** Restated, byte-for-byte, from `TransferIntelligenceContext`'s own identical declaration — the spec's four aging buckets, a closed, ordered vocabulary. */
export type TransferAgingBucket = '0-7' | '8-15' | '16-30' | '30+';

/** Canonical census display order — the spec's four aging buckets, youngest first. Restated, byte-for-byte, from `TransferIntelligenceContext`'s own identical declaration. */
export const TRANSFER_AGING_BUCKETS: readonly TransferAgingBucket[] = ['0-7', '8-15', '16-30', '30+'];

/** Restated, byte-for-byte, from `ExecutiveIntelligenceContext`'s own identical declarations — the closed domain/severity vocabularies every `ExecutiveAlert` carries. */
export type ExecutiveAlertDomain = 'RESOURCE_GAP' | 'WORKFORCE_PRESSURE' | 'PLANNING_FOCUS_RISK';
export type ExecutiveAlertSeverity = 'WARNING' | 'CRITICAL';

/** Restated, byte-for-byte, from `ExecutiveIntelligenceContext`'s own identical declaration — one cross-domain alert, re-expressed as an executive-facing escalation entry. */
export interface ExecutiveAlert {
  domain: ExecutiveAlertDomain;
  severity: ExecutiveAlertSeverity;
  title: string;
  description: string;
  poolId: string;
  poolCode: string;
  poolName: string;
}

/** Restated, byte-for-byte, from `ExecutiveIntelligenceContext`'s own identical declaration — the full alert feed plus its zero-filled `{CRITICAL, WARNING}` census. Carried verbatim onto the Portfolio Report's `executiveAlerts` (see that report's header for why narrowing it would require a join that does not exist). */
export interface ExecutiveAlertsReport {
  alerts: ExecutiveAlert[];
  totalCritical: number;
  totalWarning: number;
}

// --- Portfolio Report shapes ---------------------------------------------------

/** The closed, six-value `Project.status` lifecycle vocabulary `WorkflowService.WORKFLOW_DEFINITIONS` governs — restated, byte-for-byte, from the backend `ProjectLifecycleStatus`. See that type's backend header for the full transition-graph rationale. */
export type ProjectLifecycleStatus = 'DRAFT' | 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';

/** Canonical census display order — lifecycle order (there is no "most severe" project status; this is a census, not an escalation feed). Restated, byte-for-byte, from the backend `PROJECT_LIFECYCLE_STATUSES`. */
export const PROJECT_LIFECYCLE_STATUSES: readonly ProjectLifecycleStatus[] = [
  'DRAFT',
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
];

/** The spec's "Project counts" — a zero-filled census of every active project's lifecycle status. */
export interface PortfolioProjectCensus {
  totalProjects: number;
  statusCounts: Record<ProjectLifecycleStatus, number>;
}

/** The closed, five-value schedule-stress classification vocabulary — the four bands `computeScheduleStress` assigns plus this layer's own `NOT_CALCULATED` (a project with no calculated metric, OR a calculated metric whose own `classification` is itself `null` — "no milestones to score." Both fold into one value; see the backend `ScheduleStressClassification`'s header for the full "two cases, one observable fact" rationale). Restated, byte-for-byte, from the backend declaration. */
export type ScheduleStressClassification = 'ON_TRACK' | 'LOW_RISK' | 'MEDIUM_RISK' | 'HIGH_RISK' | 'NOT_CALCULATED';

/** Canonical census display order — healthiest first, `NOT_CALCULATED` last (an "unknown," not a severity tier). Restated, byte-for-byte, from the backend `SCHEDULE_STRESS_CLASSIFICATIONS`. */
export const SCHEDULE_STRESS_CLASSIFICATIONS: readonly ScheduleStressClassification[] = [
  'ON_TRACK',
  'LOW_RISK',
  'MEDIUM_RISK',
  'HIGH_RISK',
  'NOT_CALCULATED',
];

/** The spec's "Schedule stress distribution" — a zero-filled census over the closed five-value vocabulary above. `totalProjects` is restated here (rather than assumed equal to `PortfolioProjectCensus.totalProjects`) so this census stays self-checking. */
export interface ScheduleStressCensus {
  totalProjects: number;
  classificationCounts: Record<ScheduleStressClassification, number>;
}

/** The spec's "Resource pressure impact" — deliberately rendered as ORG-WIDE WORKFORCE-PRESSURE CONTEXT, not a derived per-project impact score (no project↔pool↔pressure join exists anywhere in this codebase — see the backend `PortfolioWorkforceContext`'s header for the confirmed absence and why inventing one here would be re-derivation, not composition). A verbatim carry of `ResourcePlanningSummary.pressureCounts`/`totalCriticalPools`. */
export interface PortfolioWorkforceContext {
  pressureCounts: Record<WorkforcePressureLevel, number>;
  totalCriticalPools: number;
}

/** `GET /executive-reporting/portfolio` — the spec's four named sections: project counts, schedule-stress distribution, resource-pressure context, and the SAME cross-domain `ExecutiveAlertsReport` carried through verbatim. */
export interface PortfolioReport {
  projectCounts: PortfolioProjectCensus;
  scheduleStressDistribution: ScheduleStressCensus;
  resourcePressureContext: PortfolioWorkforceContext;
  executiveAlerts: ExecutiveAlertsReport;
}

// --- Workforce Report shapes (restated from `ResourceGapContext`/`ResourcePlanningContext`) -

/** Restated, byte-for-byte, from `ResourceGapContext`'s own identical declarations — the spec's Demand/Supply/Gap triads. */
export interface ResourceDemand {
  requiredEmployees: number;
  requiredPlanningFocusEmployees: number;
  requiredUtilizationCapacity: number;
}
export interface ResourceSupply {
  availableEmployees: number;
  availablePlanningFocusEmployees: number;
  availableUtilizationCapacity: number;
}
export type GapDirection = 'SHORTAGE' | 'SURPLUS' | 'BALANCED';
export interface ResourceGapAnalysis {
  headcountGap: number;
  headcountGapDirection: GapDirection;
  planningFocusHeadcountGap: number;
  planningFocusHeadcountGapDirection: GapDirection;
  utilizationCapacityGap: number;
  utilizationCapacityGapDirection: GapDirection;
}

/** Restated, byte-for-byte, from `ResourceGapContext`'s own identical declaration — the org-wide Resource Gap headline this report carries verbatim as `resourceGapSummary`. */
export interface ResourceGapSummary {
  totalPools: number;
  statusCounts: Record<ResourceGapStatus, number>;
  organization: {
    demand: ResourceDemand;
    supply: ResourceSupply;
    gap: ResourceGapAnalysis;
    status: ResourceGapStatus;
  };
}

/** Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration — the small pool-identity ref every planning shape below carries. */
export interface ResourcePlanningPoolRef {
  id: string;
  code: string;
  name: string;
}

/** Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration. */
export interface ResourcePlanningPoolSummary {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  utilizationCapacityGap: number;
}

/** Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration — one pool's workforce-pressure read. */
export interface WorkforcePressure {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  resourceGapStatus: ResourceGapStatus;
  capacityGapRatio: number;
  pressure: WorkforcePressureLevel;
}

/** `GET /resource-planning/pressure`, carried verbatim onto this report as `pressureDistribution`. Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration — every pool, all four tiers present (a census, not an escalation list). */
export interface WorkforcePressureReport {
  pools: WorkforcePressure[];
}

/** Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration — one pool's planning-focus shortfall read. */
export interface PlanningFocusRisk {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  requiredPlanningFocusEmployees: number;
  availablePlanningFocusEmployees: number;
  planningFocusShortfall: number;
  shortageSeverity: number;
  riskClassification: PlanningFocusRiskLevel;
}

/** `GET /resource-planning/planning-focus-risk`, carried verbatim onto this report as `planningFocusRisks`. Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration — an escalation list (only pools with an actual shortfall appear). */
export interface PlanningFocusRiskReport {
  pools: PlanningFocusRisk[];
}

/** Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration — one candidate surplus→shortage pairing. */
export interface BalancingOpportunity {
  sourcePool: ResourcePlanningPoolSummary;
  destinationPool: ResourcePlanningPoolSummary;
  gapReductionPotential: number;
}

/** `GET /resource-planning/balancing-opportunities`, carried verbatim onto this report as `balancingOpportunities`. Restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration. */
export interface BalancingOpportunitiesReport {
  opportunities: BalancingOpportunity[];
}

/** `GET /executive-reporting/workforce` — the spec's four named sections, EACH a verbatim carry of an already-built planning-engine read (no headline to extract, no join to build, no bound to choose — see the backend `WorkforceReport`'s header for why this is the most direct "report = a named bundle of existing reads" shape in this whole phase). */
export interface WorkforceReport {
  resourceGapSummary: ResourceGapSummary;
  pressureDistribution: WorkforcePressureReport;
  planningFocusRisks: PlanningFocusRiskReport;
  balancingOpportunities: BalancingOpportunitiesReport;
}

// --- Transfer Report shapes (restated from `TransferIntelligenceContext`) ------

/** Restated, byte-for-byte, from `TransferIntelligenceContext`'s own identical declarations — the spec's pipeline census. */
export interface TransferPipelineStatusCount {
  status: string;
  count: number;
}
export interface TransferPipelineSummary {
  counts: TransferPipelineStatusCount[];
  total: number;
}

/** A narrow selection from `TransferAgingAnalysis` — `asOf` (ISO-8601 string; see this file's header "boundary conversions" note — parse with `new Date(asOf)`) plus the zero-filled `bucketCounts` census, WITHOUT the per-request roster the operational Aging view renders. */
export interface TransferAgingSummary {
  asOf: string;
  bucketCounts: Record<TransferAgingBucket, number>;
}

/** One pool's transfer-flow tally — a flattened `TransferPoolAggregate` (the nested `pool` ref flattened to `poolId`/`poolCode`/`poolName`, the SAME flattening `OrganizationHealthPool` applies to its own pool ref). */
export interface TransferFlowEntry {
  poolId: string;
  poolCode: string;
  poolName: string;
  totalRequests: number;
  approved: number;
  rejected: number;
  cancelled: number;
}

/** The spec's "Transfer trends" — read as MOVEMENT trends: `TransferSourceDestinationAnalytics`, ranked by volume and bounded at `EXECUTIVE_REPORT_HIGHLIGHT_LIMIT` (`5`), with the unbounded totals carried alongside (the SAME "no silent caps" pairing `PlanningOutlook`'s `topPressurePools`/`topOpportunities` establish — see the backend `TransferTrends`'s header for why this honest mapping, not a calendar-period aggregation that does not exist anywhere in this codebase, is the correct read). */
export interface TransferTrends {
  totalSourcePools: number;
  totalDestinationPools: number;
  topSourcePools: TransferFlowEntry[];
  topDestinationPools: TransferFlowEntry[];
}

/** `GET /executive-reporting/transfers` — the spec's five named sections: pipeline counts (verbatim), approval/rejection rate (selected, `null` carried through under the identical "no decided request yet" condition), an aging summary (narrowed), and transfer trends (mapped — see `TransferTrends`'s header). */
export interface TransferReport {
  pipelineCounts: TransferPipelineSummary;
  approvalRate: number | null;
  rejectionRate: number | null;
  agingSummary: TransferAgingSummary;
  transferTrends: TransferTrends;
}

// --- Executive Summary Report shapes (restated from `ExecutiveIntelligenceContext`) -

/** Restated, byte-for-byte, from `ExecutiveIntelligenceContext`'s own identical declarations — the four cross-domain headline snapshots `ExecutiveSummary` itself carries, reused here verbatim. */
export interface ExecutiveOrganizationSnapshot {
  totalEmployees: number;
  totalPools: number;
  utilizationPercent: number;
}
export interface ExecutiveTransferSnapshot {
  totalRequests: number;
  activeRequests: number;
  approvalRate: number | null;
  averageApprovalTimeDays: number | null;
}
export interface ExecutiveResourceGapSnapshot {
  organizationStatus: ResourceGapStatus;
  statusCounts: Record<ResourceGapStatus, number>;
}
export interface ExecutivePlanningSnapshot {
  totalShortagePools: number;
  totalSurplusPools: number;
  totalCriticalPools: number;
  totalPlanningFocusShortages: number;
  totalBalancingOpportunities: number;
}

/** The portfolio slice of the Executive Summary Report — the SAME two censuses `PortfolioReport` carries in full, restated under an executive-summary-appropriate "health" heading. */
export interface ExecutiveSummaryReportPortfolioHighlights {
  projectCounts: PortfolioProjectCensus;
  scheduleStressDistribution: ScheduleStressCensus;
}

/** The workforce slice of the Executive Summary Report — `ExecutiveSummary.resourceGap`/`.planning`, carried through verbatim. */
export interface ExecutiveSummaryReportWorkforceHighlights {
  resourceGap: ExecutiveResourceGapSnapshot;
  planning: ExecutivePlanningSnapshot;
}

/** The escalation slice of the Executive Summary Report — the zero-filled `{totalCritical, totalWarning}` census plus a `CRITICAL`-first `topAlerts` cut bounded at `EXECUTIVE_REPORT_HIGHLIGHT_LIMIT`. */
export interface ExecutiveSummaryReportAlertHighlights {
  totalCritical: number;
  totalWarning: number;
  topAlerts: ExecutiveAlert[];
}

/** `GET /executive-reporting/executive-summary` — the spec's front-door management bundle: one organization-wide headline per named section (Organization overview, Portfolio health, Workforce health, Transfer performance, Critical alerts), each a verbatim carry or a documented, bounded selection — see the backend `ExecutiveSummaryReport`'s header for exactly which. */
export interface ExecutiveSummaryReport {
  organizationOverview: ExecutiveOrganizationSnapshot;
  portfolioHealth: ExecutiveSummaryReportPortfolioHighlights;
  workforceHealth: ExecutiveSummaryReportWorkforceHighlights;
  transferPerformance: ExecutiveTransferSnapshot;
  criticalAlerts: ExecutiveSummaryReportAlertHighlights;
}

// =============================================================================

export interface ExecutiveReportingContextValue {
  /** `GET /executive-reporting/executive-summary` — see `ExecutiveSummaryReport`. */
  fetchExecutiveSummaryReport: () => Promise<ExecutiveReportEnvelope<ExecutiveSummaryReport>>;
  /** `GET /executive-reporting/workforce` — see `WorkforceReport`. */
  fetchWorkforceReport: () => Promise<ExecutiveReportEnvelope<WorkforceReport>>;
  /** `GET /executive-reporting/transfers` — see `TransferReport`. */
  fetchTransferReport: () => Promise<ExecutiveReportEnvelope<TransferReport>>;
  /** `GET /executive-reporting/portfolio` — see `PortfolioReport`. */
  fetchPortfolioReport: () => Promise<ExecutiveReportEnvelope<PortfolioReport>>;
}

const ExecutiveReportingContext = createContext<ExecutiveReportingContextValue | undefined>(undefined);

const STORAGE_KEY = 'pwip.auth.accessToken';

/**
 * Thin fetch wrapper attaching the bearer token and parsing JSON —
 * deliberately duplicated from the sibling contexts' `apiFetch` rather than
 * imported or extracted to a shared module — see `OrganizationQueryContext`'s
 * identical header note for the full "small, intentional duplication" rationale.
 */
async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem(STORAGE_KEY);
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`/api${path}`, { ...init, headers });

  if (!response.ok) {
    throw new Error(`Request to ${path} failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

export function ExecutiveReportingProvider({ children }: { children: ReactNode }) {
  const fetchExecutiveSummaryReport = useCallback(
    () => apiFetch<ExecutiveReportEnvelope<ExecutiveSummaryReport>>('/executive-reporting/executive-summary'),
    [],
  );

  const fetchWorkforceReport = useCallback(
    () => apiFetch<ExecutiveReportEnvelope<WorkforceReport>>('/executive-reporting/workforce'),
    [],
  );

  const fetchTransferReport = useCallback(
    () => apiFetch<ExecutiveReportEnvelope<TransferReport>>('/executive-reporting/transfers'),
    [],
  );

  const fetchPortfolioReport = useCallback(
    () => apiFetch<ExecutiveReportEnvelope<PortfolioReport>>('/executive-reporting/portfolio'),
    [],
  );

  const value = useMemo<ExecutiveReportingContextValue>(
    () => ({
      fetchExecutiveSummaryReport,
      fetchWorkforceReport,
      fetchTransferReport,
      fetchPortfolioReport,
    }),
    [fetchExecutiveSummaryReport, fetchWorkforceReport, fetchTransferReport, fetchPortfolioReport],
  );

  return <ExecutiveReportingContext.Provider value={value}>{children}</ExecutiveReportingContext.Provider>;
}

/** Hook for consuming the Executive Reporting API client anywhere within `<ExecutiveReportingProvider>`. */
export function useExecutiveReporting(): ExecutiveReportingContextValue {
  const context = useContext(ExecutiveReportingContext);
  if (!context) {
    throw new Error('useExecutiveReporting() must be used within a <ExecutiveReportingProvider>');
  }
  return context;
}
